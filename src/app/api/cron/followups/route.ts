import { NextRequest, NextResponse } from "next/server";
import { runFollowups } from "@/lib/followups";

const CRON_SECRET = process.env.CRON_SECRET;

export const dynamic = "force-dynamic";

function authorized(req: NextRequest): boolean {
  if (!CRON_SECRET) return false;
  const auth = req.headers.get("authorization");
  if (auth === `Bearer ${CRON_SECRET}`) return true;
  return req.nextUrl.searchParams.get("secret") === CRON_SECRET;
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const result = await runFollowups();
  return NextResponse.json({ ok: true, ...result });
}

export async function POST(req: NextRequest) {
  return GET(req);
}
