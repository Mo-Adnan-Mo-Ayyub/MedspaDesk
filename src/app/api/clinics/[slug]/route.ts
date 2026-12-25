import { NextRequest, NextResponse } from "next/server";
import { deleteClinic, saveClinic } from "@/lib/clinic-config";
import { getSession, isAuthConfigured } from "@/lib/auth";

async function requireAdmin() {
  if (!isAuthConfigured()) return true;
  const session = await getSession();
  return session?.role === "admin";
}

export async function PATCH(req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { slug } = await context.params;
  try {
    const body = await req.json();
    const clinic = await saveClinic(body, slug);
    if (!clinic) return NextResponse.json({ error: "Invalid clinic config" }, { status: 400 });
    return NextResponse.json({ ok: true, clinic });
  } catch (err) {
    console.error("[clinics] update error", err);
    return NextResponse.json({ error: "Failed to update clinic" }, { status: 500 });
  }
}

export async function DELETE(_req: NextRequest, context: { params: Promise<{ slug: string }> }) {
  if (!(await requireAdmin())) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const { slug } = await context.params;
  try {
    const removed = await deleteClinic(slug);
    return NextResponse.json({ ok: removed });
  } catch (err) {
    console.error("[clinics] delete error", err);
    return NextResponse.json({ error: "Failed to delete clinic" }, { status: 500 });
  }
}
