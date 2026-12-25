import { NextRequest, NextResponse } from "next/server";
import { getClinicBySlug, publicClinic } from "@/lib/clinic-config";

export async function GET(req: NextRequest) {
  const slug = req.nextUrl.searchParams.get("slug");
  const config = await getClinicBySlug(slug);
  return NextResponse.json({ clinic: publicClinic(config) }, { headers: { "Cache-Control": "public, max-age=60" } });
}
