import { promises as fs } from "fs";
import path from "path";
import {
  ClinicConfig,
  DEMO_CLINIC,
  DEMO_SLUG,
  sanitizeClinicConfig,
  slugify,
} from "./clinic-shared";

export * from "./clinic-shared";

const DATA_DIR = path.join(process.cwd(), "data");
const CLINICS_FILE = path.join(DATA_DIR, "clinics.json");
const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const TABLE = process.env.SUPABASE_CLINICS_TABLE || "clinics";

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

async function ensureFile() {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
    try {
      await fs.access(CLINICS_FILE);
    } catch {
      await fs.writeFile(CLINICS_FILE, JSON.stringify([DEMO_CLINIC], null, 2), "utf8");
    }
  } catch {
    // Read-only filesystem (e.g. Vercel). File fallback is dev-only.
  }
}

async function readFileClinics(): Promise<ClinicConfig[]> {
  try {
    const parsed = JSON.parse(await fs.readFile(CLINICS_FILE, "utf8"));
    const list = Array.isArray(parsed) ? parsed : [];
    const normalized = list.map((c) => sanitizeClinicConfig(c)).filter((c): c is ClinicConfig => !!c);
    return normalized.some((c) => c.slug === DEMO_SLUG) ? normalized : [DEMO_CLINIC, ...normalized];
  } catch {
    return [DEMO_CLINIC];
  }
}

async function writeFileClinics(clinics: ClinicConfig[]) {
  await ensureFile();
  await fs.writeFile(CLINICS_FILE, JSON.stringify(clinics, null, 2), "utf8");
}

function rowToClinic(row: any): ClinicConfig | null {
  const cfg = row?.config || row;
  return sanitizeClinicConfig({ ...cfg, slug: row?.slug || cfg?.slug, active: row?.active ?? cfg?.active });
}

export async function listClinics(): Promise<ClinicConfig[]> {
  if (useSupabase()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?select=*&order=slug.asc&limit=200`, {
        headers: headers(),
        cache: "no-store",
      });
      if (res.ok) {
        const rows = await res.json();
        const clinics = (Array.isArray(rows) ? rows : []).map(rowToClinic).filter((c): c is ClinicConfig => !!c);
        if (clinics.length) return clinics;
      }
    } catch (err) {
      console.error("[clinics] Supabase read failed, using fallback:", err);
    }
  }
  return readFileClinics();
}

export async function getClinicBySlug(slug?: string | null): Promise<ClinicConfig> {
  if (!slug || slug === DEMO_SLUG) return DEMO_CLINIC;
  const cleanSlug = slugify(slug);
  if (!cleanSlug) return DEMO_CLINIC;
  if (useSupabase()) {
    try {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?slug=eq.${encodeURIComponent(cleanSlug)}&select=*&limit=1`, {
        headers: headers(),
        cache: "no-store",
      });
      if (res.ok) {
        const rows = await res.json();
        const found = Array.isArray(rows) && rows[0] ? rowToClinic(rows[0]) : null;
        if (found) return found;
      }
    } catch (err) {
      console.error("[clinics] Supabase lookup failed:", err);
    }
  }
  const local = await readFileClinics();
  return local.find((c) => c.slug === cleanSlug) || DEMO_CLINIC;
}

export async function saveClinic(input: unknown, existingSlug?: string): Promise<ClinicConfig | null> {
  const existing = existingSlug ? (await listClinics()).find((c) => c.slug === existingSlug) : undefined;
  const config = sanitizeClinicConfig(input, existing);
  if (!config) return null;

  if (useSupabase()) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}`, {
      method: "POST",
      headers: { ...headers(), Prefer: "resolution=merge-duplicates,return=representation" },
      body: JSON.stringify({
        slug: config.slug,
        name: config.name,
        city: config.city,
        active: config.active,
        config,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      const t = await res.text().catch(() => "");
      throw new Error(`Supabase clinic upsert failed: ${res.status} ${t}`);
    }
    return config;
  }

  const clinics = await readFileClinics();
  const idx = clinics.findIndex((c) => c.slug === config.slug);
  if (idx >= 0) clinics[idx] = config;
  else clinics.push(config);
  await writeFileClinics(clinics);
  return config;
}

export async function deleteClinic(slug: string): Promise<boolean> {
  if (slug === DEMO_SLUG) return false;
  if (useSupabase()) {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${TABLE}?slug=eq.${encodeURIComponent(slug)}`, {
      method: "DELETE",
      headers: headers(),
    });
    if (!res.ok) throw new Error(`Supabase clinic delete failed: ${res.status}`);
  }
  const clinics = await readFileClinics();
  const next = clinics.filter((c) => c.slug !== slug);
  if (next.length === clinics.length) return false;
  await writeFileClinics(next);
  return true;
}
