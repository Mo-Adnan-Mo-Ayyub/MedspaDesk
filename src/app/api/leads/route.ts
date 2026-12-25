import { NextRequest, NextResponse } from "next/server";
import { addLead, readLeads, updateLead } from "@/lib/leads-store";
import { sendNewLeadNotification } from "@/lib/notify";
import { getServiceValue } from "@/lib/demo-business";
import { LeadInput, LeadStatus } from "@/lib/types";

function isValidPhone(phone: string) {
  const trimmed = phone.trim();
  if (/[a-zA-Z]/.test(trimmed)) return false;
  if (!/^[\d\s+\-().]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  let d = digits;
  if (digits.length === 11 && digits.startsWith("1")) d = digits.slice(1);
  if (d.length !== 10) return false;
  if (d[0] === "0" || d[0] === "1") return false;
  if (d[3] === "0" || d[3] === "1") return false;
  if (/^(\d)\1{9}$/.test(d)) return false;
  if (d === "1234567890" || d === "0123456789" || d === "9876543210") return false;
  return true;
}

function isValidEmail(email: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
}

function isValidName(name: string) {
  const t = name.trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 60) return false;
  if (!/^[a-zA-Z\s'.-]+$/.test(t)) return false;
  const letters = t.match(/[a-zA-Z]/g) || [];
  if (letters.length < 2) return false;
  if (/\d/.test(t)) return false;
  const parts = t.split(" ").filter(Boolean);
  if (parts.length < 2) return false;
  if (parts.some((p) => p.replace(/[^a-zA-Z]/g, "").length < 2)) return false;
  return true;
}

function clean(value: unknown, max = 200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

const ALLOWED_STATUSES: LeadStatus[] = ["new", "contacted", "booked", "completed", "cancelled", "no_show"];

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as Partial<LeadInput>;
    const name = clean(body.name, 80);
    const phone = clean(body.phone, 30);
    const email = clean(body.email, 120);
    const service = clean(body.service, 80);
    const preferredTime = clean(body.preferredTime, 120);
    const notes = clean(body.notes, 500);
    const source = clean(body.source, 40) || "website-chat";

    if (!isValidName(name)) {
      return NextResponse.json({ error: "Please provide a valid full name" }, { status: 400 });
    }
    if (!isValidPhone(phone)) {
      return NextResponse.json({ error: "Please provide a valid US phone number" }, { status: 400 });
    }
    if (!service) {
      return NextResponse.json({ error: "Please select a service" }, { status: 400 });
    }
    if (!preferredTime) {
      return NextResponse.json({ error: "Please provide a preferred time" }, { status: 400 });
    }
    if (email && !isValidEmail(email)) {
      return NextResponse.json({ error: "Please provide a valid email address" }, { status: 400 });
    }

    const lead = await addLead({
      name,
      phone,
      email,
      service,
      preferredTime,
      notes,
      source,
      estimatedValue: getServiceValue(service),
      transcript: Array.isArray(body.transcript) ? body.transcript.slice(-40) : [],
    });

    // Fire-and-wait notification (but don't fail the lead capture if email fails)
    const notify = await sendNewLeadNotification(lead).catch((e) => {
      console.error("[leads] notify error", e);
      return { ok: false, error: "notify_failed" as const };
    });

    return NextResponse.json({ ok: true, lead, notified: notify.ok });
  } catch (err) {
    console.error("Lead save error", err);
    return NextResponse.json({ error: "Failed to save lead" }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = clean(body.id, 100);
    if (!id) return NextResponse.json({ error: "Missing lead id" }, { status: 400 });

    const patch: Record<string, unknown> = {};
    if (body.status !== undefined) {
      if (!ALLOWED_STATUSES.includes(body.status)) {
        return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      }
      patch.status = body.status;
    }
    if (body.internalNotes !== undefined) patch.internalNotes = clean(body.internalNotes, 1000);
    if (body.notes !== undefined) patch.notes = clean(body.notes, 1000);
    if (body.preferredTime !== undefined) patch.preferredTime = clean(body.preferredTime, 120);
    if (body.service !== undefined) patch.service = clean(body.service, 80);
    if (body.confirmedValue !== undefined) {
      const n = Number(body.confirmedValue);
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: "Invalid confirmed value" }, { status: 400 });
      patch.confirmedValue = Math.round(n);
    }
    if (body.estimatedValue !== undefined) {
      const n = Number(body.estimatedValue);
      if (!Number.isFinite(n) || n < 0) return NextResponse.json({ error: "Invalid estimated value" }, { status: 400 });
      patch.estimatedValue = Math.round(n);
    }

    const updated = await updateLead(id, patch as any);
    if (!updated) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    return NextResponse.json({ ok: true, lead: updated });
  } catch (err) {
    console.error("Lead update error", err);
    return NextResponse.json({ error: "Failed to update lead" }, { status: 500 });
  }
}

export async function GET() {
  const leads = await readLeads();
  return NextResponse.json({ leads });
}
