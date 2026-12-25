import { promises as fs } from "fs";
import path from "path";
import { Lead, LeadInput, LeadStatus } from "./types";
import { getServiceValue } from "./demo-business";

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

function normalizeLead(raw: any): Lead {
  return {
    id: String(raw.id),
    createdAt: raw.createdAt || raw.created_at || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.updated_at || raw.createdAt || raw.created_at || new Date().toISOString(),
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
    transcript: Array.isArray(raw.transcript) ? raw.transcript : [],
  };
}

function toDb(lead: Lead) {
  // Store both snake_case and camelCase-friendly fields by using a single JSON-friendly row.
  // Table schema (see README): id text pk, created_at timestamptz, updated_at timestamptz, status text,
  // name text, phone text, email text, service text, preferred_time text, notes text, source text,
  // estimated_value int, confirmed_value int, internal_notes text, transcript jsonb
  return {
    id: lead.id,
    created_at: lead.createdAt,
    updated_at: lead.updatedAt,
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

async function ensureStore() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DATA_FILE);
  } catch {
    await fs.writeFile(DATA_FILE, "[]", "utf8");
  }
}

async function readLeadsFile(): Promise<Lead[]> {
  await ensureStore();
  const raw = await fs.readFile(DATA_FILE, "utf8");
  try {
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

async function readLeadsSupabase(): Promise<Lead[]> {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?select=*&order=created_at.desc&limit=500`;
  const res = await fetch(url, { headers: headers(), cache: "no-store" });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Supabase read failed: ${res.status} ${t}`);
  }
  const data = await res.json();
  return Array.isArray(data) ? data.map(normalizeLead) : [];
}

async function addLeadSupabase(lead: Lead): Promise<Lead> {
  const url = `${SUPABASE_URL}/rest/v1/${TABLE}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { ...headers(), Prefer: "return=representation" },
    body: JSON.stringify(toDb(lead)),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Supabase insert failed: ${res.status} ${t}`);
  }
  const data = await res.json().catch(() => null);
  if (Array.isArray(data) && data[0]) return normalizeLead(data[0]);
  return lead;
}

async function updateLeadSupabase(id: string, patch: Partial<Lead>): Promise<Lead | null> {
  const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (patch.status !== undefined) dbPatch.status = patch.status;
  if (patch.internalNotes !== undefined) dbPatch.internal_notes = patch.internalNotes;
  if (patch.confirmedValue !== undefined) dbPatch.confirmed_value = patch.confirmedValue;
  if (patch.estimatedValue !== undefined) dbPatch.estimated_value = patch.estimatedValue;
  if (patch.notes !== undefined) dbPatch.notes = patch.notes;
  if (patch.preferredTime !== undefined) dbPatch.preferred_time = patch.preferredTime;
  if (patch.service !== undefined) dbPatch.service = patch.service;

  const url = `${SUPABASE_URL}/rest/v1/${TABLE}?id=eq.${encodeURIComponent(id)}`;
  const res = await fetch(url, {
    method: "PATCH",
    headers: { ...headers(), Prefer: "return=representation" },
    body: JSON.stringify(dbPatch),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error(`Supabase update failed: ${res.status} ${t}`);
  }
  const data = await res.json().catch(() => null);
  if (Array.isArray(data) && data[0]) return normalizeLead(data[0]);
  return null;
}

export async function readLeads(): Promise<Lead[]> {
  if (useSupabase()) {
    try {
      return await readLeadsSupabase();
    } catch (err) {
      console.error("[leads] Supabase read error, falling back to file:", err);
      return readLeadsFile();
    }
  }
  return readLeadsFile();
}

export async function addLead(input: LeadInput): Promise<Lead> {
  const now = new Date().toISOString();
  const lead: Lead = {
    id: `lead_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: now,
    updatedAt: now,
    status: "new",
    estimatedValue: input.estimatedValue ?? getServiceValue(input.service),
    confirmedValue: 0,
    internalNotes: "",
    ...input,
  };

  if (useSupabase()) {
    try {
      return await addLeadSupabase(lead);
    } catch (err) {
      console.error("[leads] Supabase insert error, falling back to file:", err);
      const leads = await readLeadsFile();
      leads.unshift(lead);
      await writeLeadsFile(leads);
      return lead;
    }
  }

  const leads = await readLeadsFile();
  leads.unshift(lead);
  await writeLeadsFile(leads);
  return lead;
}

export async function updateLead(id: string, patch: Partial<Pick<Lead, "status" | "internalNotes" | "confirmedValue" | "estimatedValue" | "notes" | "preferredTime" | "service">>): Promise<Lead | null> {
  if (useSupabase()) {
    try {
      const updated = await updateLeadSupabase(id, patch as Partial<Lead>);
      if (updated) return updated;
      // if not found in supabase, fall through to file attempt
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
  // auto-set confirmedValue when booked/completed if not explicitly provided
  if ((updated.status === "booked" || updated.status === "completed") && patch.confirmedValue === undefined && !leads[idx].confirmedValue) {
    updated.confirmedValue = updated.estimatedValue || getServiceValue(updated.service);
  }
  if ((updated.status === "cancelled" || updated.status === "no_show" || updated.status === "new" || updated.status === "contacted") && patch.confirmedValue === undefined) {
    // keep confirmedValue as-is unless explicitly changed; don't auto-zero
  }
  leads[idx] = updated;
  await writeLeadsFile(leads);
  return updated;
}

export function storageMode() {
  return useSupabase() ? "supabase" : "file";
}
