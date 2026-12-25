import { NextRequest, NextResponse } from "next/server";
import { addLead, readLeads, updateLead, LeadPatch } from "@/lib/leads-store";
import { sendNewLeadNotification } from "@/lib/notify";
import { sendClinicSmsAlert } from "@/lib/sms";
import { createCalendarEvent, deleteCalendarEvent } from "@/lib/calendar";
import { getBusinessHoursStatus, getServiceValue } from "@/lib/demo-business";
import { getClinicBySlug, DEMO_SLUG } from "@/lib/clinic-config";
import { nextStageForLead } from "@/lib/followups";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { getSession, isAuthConfigured } from "@/lib/auth";
import { LeadInput, LeadStatus } from "@/lib/types";
import { cleanText, isValidEmail, isValidName, isValidPhone, isValidTime } from "@/lib/validation";

const ALLOWED_STATUSES: LeadStatus[] = ["new", "contacted", "booked", "completed", "cancelled", "no_show"];
const clean = cleanText;

function validIso(value: string): boolean {
  if (!value) return true;
  const d = new Date(value);
  return !isNaN(d.getTime());
}

export async function POST(req: NextRequest) {
  if (!allowRequest(`leads:${clientKey(req)}`)) {
    return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429 });
  }
  try {
    const body = (await req.json()) as Partial<LeadInput>;
    const name = clean(body.name, 80);
    const phone = clean(body.phone, 30);
    const email = clean(body.email, 120);
    const service = clean(body.service, 80);
    const preferredTime = clean(body.preferredTime, 120);
    const notes = clean(body.notes, 500);
    const source = clean(body.source, 40) || "website-chat";
    const clinicSlug = clean(body.clinicSlug, 60) || DEMO_SLUG;
    const smsConsent = body.smsConsent === true;

    if (!isValidName(name)) return NextResponse.json({ error: "Please provide a valid full name" }, { status: 400 });
    if (!isValidPhone(phone)) return NextResponse.json({ error: "Please provide a valid US phone number" }, { status: 400 });
    if (!service) return NextResponse.json({ error: "Please select a service" }, { status: 400 });
    if (!isValidTime(preferredTime)) return NextResponse.json({ error: "Please provide a valid preferred day and time" }, { status: 400 });
    if (email && !isValidEmail(email)) return NextResponse.json({ error: "Please provide a valid email address" }, { status: 400 });

    const config = await getClinicBySlug(clinicSlug);
    const hours = getBusinessHoursStatus(new Date(), config);
    const transcript = Array.isArray(body.transcript)
      ? body.transcript
          .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .slice(-40)
          .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }))
      : [];

    const lead = await addLead({
      name,
      phone,
      email,
      service,
      preferredTime,
      notes,
      source,
      clinicSlug: config.slug,
      afterHours: !hours.open,
      smsConsent,
      estimatedValue: getServiceValue(service, config),
      transcript,
    });

    const notify = await sendNewLeadNotification(lead, config).catch((e) => {
      console.error("[leads] notify error", e);
      return { ok: false, error: "notify_failed" };
    });
    const sms = await sendClinicSmsAlert(lead.name, lead.service, config.smsAlertsTo).catch(() => ({ ok: false, error: "sms_failed" }));

    return NextResponse.json({ ok: true, lead, notified: notify.ok, smsAlerted: sms.ok }, { status: 201 });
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

    const patch: LeadPatch = {};
    if (body.status !== undefined) {
      if (!ALLOWED_STATUSES.includes(body.status)) return NextResponse.json({ error: "Invalid status" }, { status: 400 });
      patch.status = body.status;
    }
    if (body.internalNotes !== undefined) patch.internalNotes = clean(body.internalNotes, 1000);
    if (body.notes !== undefined) patch.notes = clean(body.notes, 1000);
    if (body.preferredTime !== undefined) patch.preferredTime = clean(body.preferredTime, 120);
    if (body.service !== undefined) patch.service = clean(body.service, 80);
    if (body.appointmentAt !== undefined) {
      const value = clean(body.appointmentAt, 40);
      if (!validIso(value)) return NextResponse.json({ error: "Invalid appointment time" }, { status: 400 });
      patch.appointmentAt = value ? new Date(value).toISOString() : "";
    }
    for (const field of ["confirmedValue", "estimatedValue"] as const) {
      if (body[field] !== undefined) {
        const n = Number(body[field]);
        if (!Number.isFinite(n) || n < 0 || n > 1_000_000) {
          return NextResponse.json({ error: `Invalid ${field}` }, { status: 400 });
        }
        patch[field] = Math.round(n);
      }
    }

    const existing = (await readLeads()).find((l) => l.id === id);
    if (!existing) return NextResponse.json({ error: "Lead not found" }, { status: 404 });
    const config = await getClinicBySlug(existing.clinicSlug);

    // Calendar write-back when Google Calendar is configured and a confirmed slot is set.
    let calendarEventId = existing.calendarEventId;
    if (patch.status === "cancelled" && calendarEventId) {
      await deleteCalendarEvent(calendarEventId, config).catch((e) => console.error("[calendar] delete failed", e));
      calendarEventId = "";
      patch.calendarEventId = "";
    } else if ((patch.status === "booked" || patch.appointmentAt) && patch.appointmentAt) {
      const merged = { ...existing, ...patch, calendarEventId: "" } as typeof existing;
      if (merged.status !== "cancelled") {
        const eventId = await createCalendarEvent(merged, config).catch((e) => {
          console.error("[calendar] create failed", e);
          return null;
        });
        if (eventId) {
          calendarEventId = eventId;
          patch.calendarEventId = eventId;
        }
      }
    }

    const updated = await updateLead(id, patch);
    if (!updated) return NextResponse.json({ error: "Lead not found" }, { status: 404 });

    // Recompute follow-up schedule when status or appointment time changes.
    if (patch.status !== undefined || patch.appointmentAt !== undefined) {
      const next = nextStageForLead({ ...updated, calendarEventId });
      if (next.stage !== updated.followupStage || next.nextAt !== updated.followupNextAt) {
        const refreshed = await updateLead(id, { followupStage: next.stage, followupNextAt: next.nextAt });
        if (refreshed) return NextResponse.json({ ok: true, lead: { ...refreshed, calendarEventId } });
      }
    }
    return NextResponse.json({ ok: true, lead: updated });
  } catch (err) {
    console.error("Lead update error", err);
    return NextResponse.json({ error: "Failed to update lead" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const clinic = req.nextUrl.searchParams.get("clinic") || undefined;
  let scope: string | undefined = clinic;
  const authConfigured = isAuthConfigured();
  if (authConfigured) {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    if (session.role === "clinic" && process.env.CLINIC_SCOPE_SLUG) {
      scope = process.env.CLINIC_SCOPE_SLUG;
    }
  }
  const leads = await readLeads(scope);
  return NextResponse.json({ leads });
}
