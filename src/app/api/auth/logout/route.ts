import { NextRequest, NextResponse } from "next/server";
import { sessionCookie } from "@/lib/auth";

function clearSession(req: NextRequest) {
  const url = new URL("/login", req.url);
  const res = NextResponse.redirect(url);
  res.cookies.set(sessionCookie.name, "", { ...sessionCookie.options, maxAge: 0 });
  return res;
}

export async function POST(req: NextRequest) {
  return clearSession(req);
}

export async function GET(req: NextRequest) {
  return clearSession(req);
}
