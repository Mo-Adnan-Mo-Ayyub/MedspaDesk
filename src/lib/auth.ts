import crypto from "crypto";
import { cookies } from "next/headers";

const COOKIE_NAME = "medspadesk_session";
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

type Role = "admin" | "clinic";

export type Session = {
  role: Role;
  exp: number;
};

function getSecret(): string | null {
  return process.env.AUTH_SECRET || null;
}

function getPasswords(): { admin: string | null; clinic: string | null } {
  return {
    admin: process.env.ADMIN_PASSWORD || null,
    clinic: process.env.CLINIC_PASSWORD || null,
  };
}

export function isAuthConfigured(): boolean {
  const { admin } = getPasswords();
  return !!admin; // admin password is the minimum to enable auth
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createSessionToken(role: Role): string | null {
  const secret = getSecret();
  if (!secret) return null;
  const session: Session = { role, exp: Date.now() + SESSION_DURATION_MS };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  const sig = sign(payload, secret);
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null): Session | null {
  const secret = getSecret();
  if (!secret || !token) return null;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload, secret);
  try {
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  } catch {
    return null;
  }
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Session;
    if (!session.role || !session.exp) return null;
    if (Date.now() > session.exp) return null;
    if (session.role !== "admin" && session.role !== "clinic") return null;
    return session;
  } catch {
    return null;
  }
}

function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function matches(input: string, configured: string | null): boolean {
  if (!configured) return false;
  if (safeEqual(input, configured)) return true;
  const trimmedConfigured = configured.trim();
  if (trimmedConfigured !== configured && safeEqual(input, trimmedConfigured)) return true;
  return false;
}

export function authenticatePassword(password: string): Role | null {
  const { admin, clinic } = getPasswords();
  // Prefer admin when passwords are identical.
  if (matches(password, admin)) return "admin";
  if (matches(password, clinic)) return "clinic";
  return null;
}

export async function getSession(): Promise<Session | null> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;
    return verifySessionToken(token);
  } catch {
    return null;
  }
}

export async function canAccessDashboard(): Promise<{ allowed: boolean; role: Role | "open" | null; authConfigured: boolean }> {
  const authConfigured = isAuthConfigured();
  if (!authConfigured) {
    // Dev mode: no password configured, allow access but warn in UI
    return { allowed: true, role: "open", authConfigured: false };
  }
  const session = await getSession();
  if (session) return { allowed: true, role: session.role, authConfigured: true };
  return { allowed: false, role: null, authConfigured: true };
}

export const sessionCookie = {
  name: COOKIE_NAME,
  options: {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: SESSION_DURATION_MS / 1000,
  },
};
