import { promises as fs } from "fs";
import path from "path";
import { Lead, LeadInput, LeadStatus, FollowupStage } from "./types";
import { getServiceValue } from "./demo-business";
import { DEMO_SLUG } from "./clinic-shared";

const DATA_DIR = path.join(process.cwd(), "data");
const DATA_FILE = path.join(DATA_DIR, "leads.json");

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TABLE = process.env.SUPABASE_LEADS_TABLE || "leads";

function useSupabase() {
  return !!(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
}

function headers() {
  return {
    apikey: SUPABASE_SERVICE_ROLE_KEY!,
    Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY!}`,
    "Content-Type": "application/json",
  };
}

function isSchemaMismatch(err: unknown, text = ""): boolean {
  const msg = String(err || "") + " " + text;
  return /42703|PGRST204|column .* does not exist|Could not find the|schema cache/i.test(msg);
}

function normalizeLead(raw: any): Lead {
  return {
    id: String(raw.id),
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.updated_at || raw.createdAt || raw.created_at || new Date().toISOString(),
    clinicSlug: raw.clinicSlug || raw.clinic_slug || DEMO_SLUG,
    afterHours: Boolean(raw.afterHours ?? raw.after_hours ?? false),
    smsConsent: Boolean(raw.smsConsent ?? raw.sms_consent ?? false),
    appointmentAt: raw.appointmentAt || raw.appointment_at || "",
    calendarEventId: raw.calendarEventId || raw.calendar_event_id || "",
    followupStage: (raw.followupStage || raw.followup_stage || "none") as FollowupStage,
    followupNextAt: raw.followupNextAt || raw.followup_next_at || "",
    followupLog: Array.isArray(raw.followupLog)
      ? raw.followupLog
      : Array.isArray(raw.followup_log)
      ? raw.followup_log
      : [],
    name: raw.name || "",
    phone: raw.phone || "",
    email: raw.email || "",
    service: raw.service || "",
    preferredTime: raw.preferredTime || raw.preferred_time || "",
    notes: raw.notes || "",
    source: raw.source || "website-chat",
    status: (raw.status as LeadStatus) || "new",
    estimatedValue: Number(raw.estimatedValue ?? raw.estimated_value ?? 0) || 0,
    confirmedValue: Number(raw.confirmedValue ?? raw.confirmed_value ?? 0) || 0,
    internalNotes: raw.internalNotes || raw.internal_notes || "",
    transcript: Array.isArray(raw.transcript)
      ? raw.transcript
          .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
          .slice(-40)
          .map((m: any) => ({ role: m.role, content: m.content.slice(0, 2000) }))
      : [],
  };
}

function toDb(lead: Lead) {
  return {
    id: lead.id,
    created_at: lead.createdAt,
    updated_at: lead.updatedAt,
    clinic_slug: lead.clinicSlug,
    after_hours: lead.afterHours,
    sms_consent: lead.smsConsent,
    appointment_at: lead.appointmentAt || null,
    calendar_event_id: lead.calendarEventId || null,
    followup_stage: lead.followupStage,
    followup_next_at: lead.followupNextAt || null,
    followup_log: lead.followupLog,
    status: lead.status,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    service: lead.service,
    preferred_time: lead.preferredTime,
    notes: lead.notes,
    source: lead.source,
    estimated_value: lead.estimatedValue,
    confirmed_value: lead.confirmedValue,
    internal_notes: lead.internalNotes,
    transcript: lead.transcript,
  };
}

function toDbCore(lead: Lead) {
  const full = toDb(lead);
  const { clinic_slug, after_hours, sms_consent, appointment_at, calendar_event_id, followup_stage, followup_next_at, followup_log, ...core } = full;
  void clinic_slug; void after_hours; void sms_consent; void appointment_at; void calendar_event_id; void followup_stage; void followup_next_at; void followup_log;
  return core;
}

async function ensureStore() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      await fs.access(DATA_FILE);
    } catch {
      await fs.writeFile(DATA_FILE, "[]", "utf8");
    }
  } catch {
    // Read-only filesystem (e.g. Vercel). File fallback is dev-only.
  }
}

async function readLeadsFile(): Promise<Lead[]> {
  try {
    const raw = await fs.readFile(DATA_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeLead) : [];
  } catch {
    return [];
  }
}

async function writeLeadsFile(leads: Lead[]) {
  await ensureStore();
  await fs.writeFile(DATA_FILE, JSON.stringify(leads, null, 2), "utf8");
}

async function readLeadsSupabase(clinicSlug?: string): Promise<Lead[]> {
  const filter = clinicSlug ? `&clinic_slug=eq.${encodeURIComponent(clinicSlug)}` : "";
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?select=*&order=created_at.desc&limit=500${filter}`;
  const res = await fetch(url, { headers: headers(), cache: "no-store" });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    if (clinicSlug && isSchemaMismatch(null, t)) {
      return readLeadsSupabase();
    }
    throw new Error(`Supabase read failed: ${res.status} ${t}`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data.map(normalizeLead) : [];
}

async function addLeadSupabase(lead: Lead): Promise<Lead> {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}`;
  let res = await fetch(url, {
    method: "POST",
    headers: { ...headers(), Prefer: "return=representation" },
    body: JSON.stringify(toDb(lead)),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    if (isSchemaMismatch(null, t)) {
      res = await fetch(url, {
        method: "POST",
        headers: { ...headers(), Prefer: "return=representation" },
        body: JSON.stringify(toDbCore(lead)),
      });
    } else {
      throw new Error(`Supabase insert failed: ${res.status} ${t}`);
    }
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Supabase insert failed: ${res.status} ${t}`);
  }
  const data = await res.json().catch(() => null);
  if (Array.isArray(data) && data[0]) return normalizeLead(data[0]);
  return lead;
}

export type LeadPatch = Partial<
  Pick<
    Lead,
    | "status"
    | "internalNotes"
    | "confirmedValue"
    | "estimatedValue"
    | "notes"
    | "preferredTime"
    | "service"
    | "appointmentAt"
    | "calendarEventId"
    | "followupStage"
    | "followupNextAt"
    | "followupLog"
  >
>;

function patchToDb(patch: LeadPatch): Record<string, unknown> {
  const db: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.status !== undefined) db.status = patch.status;
  if (patch.internalNotes !== undefined) db.internal_notes = patch.internalNotes;
  if (patch.confirmedValue !== undefined) db.confirmed_value = patch.confirmedValue;
  if (patch.estimatedValue !== undefined) db.estimated_value = patch.estimatedValue;
  if (patch.notes !== undefined) db.notes = patch.notes;
  if (patch.preferredTime !== undefined) db.preferred_time = patch.preferredTime;
  if (patch.service !== undefined) db.service = patch.service;
  if (patch.appointmentAt !== undefined) db.appointment_at = patch.appointmentAt || null;
  if (patch.calendarEventId !== undefined) db.calendar_event_id = patch.calendarEventId || null;
  if (patch.followupStage !== undefined) db.followup_stage = patch.followupStage;
  if (patch.followupNextAt !== undefined) db.followup_next_at = patch.followupNextAt || null;
  if (patch.followupLog !== undefined) db.followup_log = patch.followupLog;
  return db;
}

function patchToDbCore(patch: LeadPatch): Record<string, unknown> {
  const full = patchToDb(patch);
  for (const key of ["appointment_at", "calendar_event_id", "followup_stage", "followup_next_at", "followup_log"]) {
    delete full[key];
  }
  return full;
}

async function updateLeadSupabase(id: string, patch: LeadPatch): Promise<Lead | null> {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(id)}`;
  let res = await fetch(url, {
    method: "PATCH",
    headers: { ...headers(), Prefer: "return=representation" },
    body: JSON.stringify(patchToDb(patch)),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    if (isSchemaMismatch(null, t)) {
      res = await fetch(url, {
        method: "PATCH",
        headers: { ...headers(), Prefer: "return=representation" },
        body: JSON.stringify(patchToDbCore(patch)),
      });
    } else {
      throw new Error(`Supabase update failed: ${res.status} ${t}`);
    }
  }
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Supabase update failed: ${res.status} ${t}`);
  }
  const data = await res.json().catch(() => null);
  if (Array.isArray(data) && data[0]) return normalizeLead(data[0]);
  return null;
}

export async function readLeads(clinicSlug?: string): Promise<Lead[]> {
  if (useSupabase()) {
    try {
      const leads = await readLeadsSupabase(clinicSlug);
      return clinicSlug ? leads.filter((l) => l.clinicSlug === clinicSlug) : leads;
    } catch (err) {
      console.error("[leads] Supabase read error, falling back to file:", err);
    }
  }
  const leads = await readLeadsFile();
  return clinicSlug ? leads.filter((l) => l.clinicSlug === clinicSlug) : leads;
}

export async function getLeadById(id: string): Promise<Lead | null> {
  const leads = await readLeads();
  return leads.find((l) => l.id === id) || null;
}

export async function addLead(input: LeadInput): Promise<Lead> {
  const now = new Date().toISOString();
  const lead: Lead = {
    id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
    clinicSlug: input.clinicSlug || DEMO_SLUG,
    afterHours: Boolean(input.afterHours),
    smsConsent: Boolean(input.smsConsent),
    appointmentAt: input.appointmentAt || "",
    calendarEventId: "",
    followupStage: input.smsConsent ? "lead_5m" : "done",
    followupNextAt: input.smsConsent ? new Date(Date.now() + 5 * 60 * 1000).toISOString() : "",
    followupLog: [],
    status: "new",
    estimatedValue: input.estimatedValue ?? getServiceValue(input.service),
    confirmedValue: 0,
    internalNotes: "",
    name: input.name,
    phone: input.phone,
    email: input.email,
    service: input.service,
    preferredTime: input.preferredTime,
    notes: input.notes,
    source: input.source,
    transcript: input.transcript,
  };

  if (useSupabase()) {
    try {
      return await addLeadSupabase(lead);
    } catch (err) {
      console.error("[leads] Supabase insert error, falling back to file:", err);
    }
  }

  const leads = await readLeadsFile();
  leads.unshift(lead);
  await writeLeadsFile(leads);
  return lead;
}

export async function updateLead(id: string, patch: LeadPatch): Promise<Lead | null> {
  if (useSupabase()) {
    try {
      const updated = await updateLeadSupabase(id, patch);
      if (updated) return updated;
    } catch (err) {
      console.error("[leads] Supabase update error, falling back to file:", err);
    }
  }

  const leads = await readLeadsFile();
  const idx = leads.findIndex((l) => l.id === id);
  if (idx === -1) return null;
  const updated: Lead = {
    ...leads[idx],
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if ((updated.status === "booked" || updated.status === "completed") && patch.confirmedValue === undefined && !leads[idx].confirmedValue) {
    updated.confirmedValue = updated.estimatedValue || getServiceValue(updated.service);
  }
  leads[idx] = updated;
  await writeLeadsFile(leads);
  return updated;
}

export function storageMode() {
  return useSupabase() ? "supabase" : "file";
}
