import crypto from "crypto";
import { ClinicConfig } from "./clinic-shared";
import { Lead } from "./types";

const GOOGLE_CALENDAR_ID = process.env.GOOGLE_CALENDAR_ID;
const SERVICE_EMAIL = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
const PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY;

function calendarId(config: ClinicConfig): string {
  return config.googleCalendarId || GOOGLE_CALENDAR_ID || "";
}

export function isCalendarConfigured(config: ClinicConfig): boolean {
  return !!(calendarId(config) && SERVICE_EMAIL && PRIVATE_KEY);
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString("base64url");
}

let cachedToken: { token: string; exp: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.exp > Date.now() + 60_000) return cachedToken.token;
  if (!SERVICE_EMAIL || !PRIVATE_KEY) throw new Error("Google Calendar credentials missing");

  const now = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({
      iss: SERVICE_EMAIL,
      scope: "https://www.googleapis.com/auth/calendar",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const key = PRIVATE_KEY.replace(/\\n/g, "\n");
  const signature = base64url(crypto.createSign("RSA-SHA256").update(`${header}.${payload}`).sign(key));
  const jwt = `${header}.${payload}.${signature}`;

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(`Google OAuth failed: ${res.status} ${data?.error_description || data?.error || ""}`);
  }
  cachedToken = { token: data.access_token, exp: now + (data.expires_in || 3600) };
  return cachedToken.token;
}

async function googleFetch(path: string, init: RequestInit = {}): Promise<any> {
  const token = await getAccessToken();
  const res = await fetch(`https://www.googleapis.com/calendar/v3${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(init.headers || {}) },
    cache: "no-store",
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Google Calendar error ${res.status}: ${data?.error?.message || ""}`);
  return data;
}

export async function getBusyIntervals(
  config: ClinicConfig,
  timeMin: Date,
  timeMax: Date,
): Promise<{ start: Date; end: Date }[]> {
  if (!isCalendarConfigured(config)) return [];
  try {
    const data = await googleFetch("/freeBusy", {
      method: "POST",
      body: JSON.stringify({
        timeMin: timeMin.toISOString(),
        timeMax: timeMax.toISOString(),
        items: [{ id: calendarId(config) }],
      }),
    });
    const busy = data?.calendars?.[calendarId(config)]?.busy || [];
    return busy
      .map((b: any) => ({ start: new Date(b.start), end: new Date(b.end) }))
      .filter((b: any) => !isNaN(b.start.getTime()) && !isNaN(b.end.getTime()));
  } catch (err) {
    console.error("[calendar] busy lookup failed:", err);
    return [];
  }
}

export async function createCalendarEvent(lead: Lead, config: ClinicConfig): Promise<string | null> {
  if (!isCalendarConfigured(config) || !lead.appointmentAt) return null;
  const start = new Date(lead.appointmentAt);
  if (isNaN(start.getTime())) return null;
  const service = config.services.find((s) => s.name.toLowerCase() === lead.service.toLowerCase());
  const duration = service?.duration.match(/(\d+)/)?.[1];
  const minutes = duration ? Math.min(Math.max(Number(duration), 15), 180) : 30;
  const end = new Date(start.getTime() + minutes * 60_000);
  const data = await googleFetch(`/calendars/${encodeURIComponent(calendarId(config))}/events`, {
    method: "POST",
    body: JSON.stringify({
      summary: `${lead.service} — ${lead.name} (MedspaDesk)`,
      description: `Phone: ${lead.phone}\nEmail: ${lead.email || "none"}\nPreferred: ${lead.preferredTime}\nNotes: ${lead.notes || "none"}`,
      start: { dateTime: start.toISOString(), timeZone: config.timezone },
      end: { dateTime: end.toISOString(), timeZone: config.timezone },
    }),
  });
  return data?.id || null;
}

export async function deleteCalendarEvent(eventId: string, config: ClinicConfig): Promise<void> {
  if (!isCalendarConfigured(config) || !eventId) return;
  await googleFetch(`/calendars/${encodeURIComponent(calendarId(config))}/events/${encodeURIComponent(eventId)}`, {
    method: "DELETE",
  });
}

function timezoneOffsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parseInt(parts.find((p) => p.type === t)?.value || "0", 10);
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"));
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}

export function zonedTimeToUtc(dateStr: string, hhmm: string, timeZone: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = hhmm.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let utc = guess - timezoneOffsetMs(new Date(guess), timeZone);
  utc = guess - timezoneOffsetMs(new Date(utc), timeZone);
  return new Date(utc);
}

export function formatSlot12(dateStr: string, hhmm: string, timeZone: string): string {
  const dt = zonedTimeToUtc(dateStr, hhmm, timeZone);
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(dt);
}

export async function suggestSlots(
  config: ClinicConfig,
  dateStr: string,
  leads: Lead[],
): Promise<{ time: string; label: string; iso: string }[]> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return [];
  const [y, m, d] = dateStr.split("-").map(Number);
  const probe = new Date(Date.UTC(y, m - 1, d, 12));
  const dow = new Intl.DateTimeFormat("en-US", { timeZone: config.timezone, weekday: "short" }).format(probe);
  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const weekday = dayMap[dow] ?? probe.getUTCDay();
  const sched = config.schedule[weekday];
  if (!sched || config.closedDates.includes(dateStr)) return [];

  const [oh, om] = sched.open.split(":").map(Number);
  const [ch, cm] = sched.close.split(":").map(Number);
  const busy: { start: Date; end: Date }[] = [];

  if (isCalendarConfigured(config)) {
    const dayStart = zonedTimeToUtc(dateStr, "00:00", config.timezone);
    const dayEnd = new Date(dayStart.getTime() + 26 * 60 * 60 * 1000);
    busy.push(...(await getBusyIntervals(config, dayStart, dayEnd)));
  }
  for (const lead of leads) {
    if (!["booked", "completed"].includes(lead.status) || !lead.appointmentAt) continue;
    const start = new Date(lead.appointmentAt);
    if (isNaN(start.getTime())) continue;
    const localDate = new Intl.DateTimeFormat("en-CA", { timeZone: config.timezone }).format(start);
    if (localDate === dateStr) busy.push({ start, end: new Date(start.getTime() + 30 * 60_000) });
  }

  const slots: { time: string; label: string; iso: string }[] = [];
  for (let mins = oh * 60 + om; mins + 30 <= ch * 60 + cm; mins += 30) {
    const hh = String(Math.floor(mins / 60)).padStart(2, "0");
    const mm = String(mins % 60).padStart(2, "0");
    const hhmm = `${hh}:${mm}`;
    const start = zonedTimeToUtc(dateStr, hhmm, config.timezone);
    const end = new Date(start.getTime() + 30 * 60_000);
    if (busy.some((b) => start < b.end && end > b.start)) continue;
    slots.push({ time: hhmm, label: formatSlot12(dateStr, hhmm, config.timezone), iso: start.toISOString() });
    if (slots.length >= 12) break;
  }
  return slots;
}
