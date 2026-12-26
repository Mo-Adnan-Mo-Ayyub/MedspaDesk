import { NextRequest, NextResponse } from "next/server";
import { authenticatePassword, createSessionToken, sessionCookie, isAuthConfigured } from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!isAuthConfigured()) {
    return NextResponse.json(
      { error: "Auth is not configured. Set ADMIN_PASSWORD and AUTH_SECRET in environment variables." },
      { status: 400 },
    );
  }
  try {
    const body = await req.json();
    const password = typeof body.password === "string" ? body.password.trim() : "";
    const role = authenticatePassword(password);
    if (!role) {
      return NextResponse.json({ error: "Invalid password" }, { status: 401 });
    }
    const token = createSessionToken(role);
    if (!token) {
      return NextResponse.json(
        { error: "AUTH_SECRET is missing. Set AUTH_SECRET in environment variables." },
        { status: 500 },
      );
    }
    const res = NextResponse.json({ ok: true, role });
    res.cookies.set(sessionCookie.name, token, sessionCookie.options);
    return res;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
}
