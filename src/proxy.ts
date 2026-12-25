import { NextRequest, NextResponse } from "next/server";

const COOKIE_NAME = "medspadesk_session";

type Session = { role: "admin" | "clinic"; exp: number };

function getSecret(): string | null {
  return process.env.AUTH_SECRET || null;
}

function isAuthConfigured(): boolean {
  return !!process.env.ADMIN_PASSWORD;
}

async function verifyToken(token: string, secret: string): Promise<Session | null> {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
    const expected = base64urlEncode(new Uint8Array(signature));
    if (!timingSafeEqual(sig, expected)) return null;
    const json = JSON.parse(new TextDecoder().decode(base64urlDecode(payload))) as Session;
    if (!json.role || !json.exp) return null;
    if (Date.now() > json.exp) return null;
    if (json.role !== "admin" && json.role !== "clinic") return null;
    return json;
  } catch {
    return null;
  }
}

function base64urlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64urlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(str.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Protect dashboard, clinic config, CSV export and reads/updates of leads.
  // POST /api/leads stays public for the embeddable chat widget.
  const isProtected =
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/clinics") ||
    pathname.startsWith("/install") ||
    pathname.startsWith("/api/clinics") ||
    pathname.startsWith("/api/leads/export") ||
    (pathname === "/api/leads" && req.method !== "POST");

  if (!isProtected) return NextResponse.next();

  // If auth isn't configured, allow access (local dev) but the page will show a warning
  if (!isAuthConfigured()) return NextResponse.next();

  const token = req.cookies.get(COOKIE_NAME)?.value;
  const secret = getSecret();
  const session = token && secret ? await verifyToken(token, secret) : null;

  if (session) return NextResponse.next();

  // API: return 401
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Page: redirect to login
  const loginUrl = new URL("/login", req.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/clinics/:path*",
    "/install/:path*",
    "/api/leads/:path*",
    "/api/clinics/:path*",
  ],
};
