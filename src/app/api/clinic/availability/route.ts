import { NextRequest, NextResponse } from "next/server";
import { getClinicBySlug } from "@/lib/clinic-config";
import { readLeads } from "@/lib/leads-store";
import { isCalendarConfigured, suggestSlots } from "@/lib/calendar";

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug");
  const date = req.nextUrl.searchParams.get("date") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Use date=YYYY-MM-DD" }, { status: 400 });
  }
  const config = await getClinicBySlug(slug);
  const leads = await readLeads(config.slug);
  const slots = await suggestSlots(config, date, leads);
  return NextResponse.json({
    clinic: config.slug,
    date,
    timezone: config.timezone,
    liveCalendarSync: isCalendarConfigured(config),
    slots,
  });
}
