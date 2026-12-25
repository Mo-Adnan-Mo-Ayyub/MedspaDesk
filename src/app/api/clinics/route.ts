import { NextRequest, NextResponse } from "next/server";
import { listClinics, saveClinic } from "@/lib/clinic-config";
import { getSession, isAuthConfigured } from "@/lib/auth";

async function requireAdmin() {
  if (!isAuthConfigured()) return true; // local dev without passwords
  const session = await getSession();
  return session?.role === "admin";
}

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const clinics = await listClinics();
  return NextResponse.json({ clinics });
}

export async function POST(req: NextRequest) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  try {
    const body = await req.json();
    const clinic = await saveClinic(body);
    if (!clinic) return NextResponse.json({ error: "Clinic name is required" }, { status: 400 });
    return NextResponse.json({ ok: true, clinic }, { status: 201 });
  } catch (err) {
    console.error("[clinics] save error", err);
    return NextResponse.json({ error: "Failed to save clinic" }, { status: 500 });
  }
}
