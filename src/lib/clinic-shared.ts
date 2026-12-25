export type ServiceItem = {
  name: string;
  price: string;
  duration: string;
  value: number;
};

export type FaqItem = { q: string; a: string };

export type DaySchedule = { open: string; close: string } | null;

export type ClinicConfig = {
  slug: string;
  name: string;
  city: string;
  timezone: string;
  tagline: string;
  phone: string;
  email: string;
  hoursDisplay: string;
  bookingUrl: string;
  accentColor: string;
  schedule: Record<number, DaySchedule>;
  closedDates: string[];
  bookingPaused: boolean;
  bookingPausedMessage: string;
  services: ServiceItem[];
  faqs: FaqItem[];
  // Private delivery settings (never returned by public endpoints)
  notifyEmail?: string;
  smsAlertsTo?: string;
  googleCalendarId?: string;
  active: boolean;
};

export const DEMO_SLUG = "glow-aesthetics-demo";

export const DEMO_CLINIC: ClinicConfig = {
  slug: DEMO_SLUG,
  name: "Glow Aesthetics Med Spa",
  city: "Miami, FL",
  timezone: "America/New_York",
  tagline: "Look refreshed. Feel confident.",
  phone: "(305) 555-0148",
  email: "hello@glowaesthetics.demo",
  hoursDisplay: "Mon–Fri 9:00 AM – 6:00 PM, Sat 10:00 AM – 3:00 PM (Sun closed)",
  bookingUrl: "https://calendly.com/your-clinic/consult",
  accentColor: "#047857",
  schedule: {
    0: null,
    1: { open: "09:00", close: "18:00" },
    2: { open: "09:00", close: "18:00" },
    3: { open: "09:00", close: "18:00" },
    4: { open: "09:00", close: "18:00" },
    5: { open: "09:00", close: "18:00" },
    6: { open: "10:00", close: "15:00" },
  },
  closedDates: [],
  bookingPaused: false,
  bookingPausedMessage:
    "We're currently fully booked for the next few days, but I can still take your details and we'll reach out to confirm the earliest opening.",
  services: [
    { name: "Botox", price: "from $12/unit", duration: "20–30 min", value: 300 },
    { name: "Dermal Fillers", price: "from $650", duration: "45 min", value: 650 },
    { name: "Hydrafacial", price: "$199", duration: "45 min", value: 199 },
    { name: "Laser Hair Removal", price: "from $99/session", duration: "15–45 min", value: 150 },
    { name: "Microneedling", price: "$299", duration: "45 min", value: 299 },
    { name: "Free Consultation", price: "Free", duration: "15 min", value: 0 },
  ],
  faqs: [
    {
      q: "Do you offer free consultations?",
      a: "Yes — we offer a free 15-minute consultation to understand your goals and recommend the right treatment.",
    },
    {
      q: "Where are you located?",
      a: "We're in Miami, FL. The exact address is shared after you book so we can prepare for your visit.",
    },
    {
      q: "Do you accept new clients?",
      a: "Absolutely. We welcome new clients and have openings this week.",
    },
    {
      q: "What's your cancellation policy?",
      a: "We ask for 24 hours' notice for cancellations or rescheduling so we can offer the spot to another client.",
    },
  ],
  active: true,
};

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

function cleanText(v: unknown, max = 200): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

function cleanNumber(v: unknown, fallback = 0): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : fallback;
}

function validTimezone(tz: string): string {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return "America/New_York";
  }
}

function validTime(v: unknown, fallback: string): string {
  return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : fallback;
}

function parseSchedule(input: unknown, fallback: ClinicConfig["schedule"]): ClinicConfig["schedule"] {
  const schedule: ClinicConfig["schedule"] = { ...fallback };
  if (!input || typeof input !== "object") return schedule;
  const obj = input as Record<string, unknown>;
  for (let dow = 0; dow < 7; dow++) {
    if (!(String(dow) in obj)) continue;
    const entry = obj[String(dow)];
    if (!entry) {
      schedule[dow] = null;
      continue;
    }
    if (typeof entry === "object" && entry !== null) {
      const e = entry as Record<string, unknown>;
      const open = validTime(e.open, "09:00");
      const close = validTime(e.close, "18:00");
      schedule[dow] = open < close ? { open, close } : null;
    }
  }
  return schedule;
}

export function sanitizeClinicConfig(input: unknown, existing?: ClinicConfig): ClinicConfig | null {
  if (!input || typeof input !== "object") return null;
  const raw = input as Record<string, unknown>;
  const base = existing || DEMO_CLINIC;
  const name = cleanText(raw.name, 80);
  if (name.length < 2) return null;

  const slug = existing ? existing.slug : slugify(cleanText(raw.slug, 60) || name) || `clinic-${Date.now().toString(36)}`;
  const servicesRaw = Array.isArray(raw.services) ? raw.services : base.services;
  const services: ServiceItem[] = servicesRaw
    .slice(0, 30)
    .map((s) => {
      const item = (typeof s === "object" && s !== null ? s : {}) as Record<string, unknown>;
      return {
        name: cleanText(item.name, 60),
        price: cleanText(item.price, 40),
        duration: cleanText(item.duration, 40),
        value: cleanNumber(item.value, 0),
      };
    })
    .filter((s) => s.name.length >= 2);

  const faqsRaw = Array.isArray(raw.faqs) ? raw.faqs : base.faqs;
  const faqs: FaqItem[] = faqsRaw
    .slice(0, 20)
    .map((f) => {
      const item = (typeof f === "object" && f !== null ? f : {}) as Record<string, unknown>;
      return { q: cleanText(item.q, 200), a: cleanText(item.a, 600) };
    })
    .filter((f) => f.q.length >= 3 && f.a.length >= 3);

  const closedDates = Array.isArray(raw.closedDates)
    ? raw.closedDates
        .filter((d): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d))
        .slice(0, 60)
    : base.closedDates;

  const schedule = parseSchedule(raw.schedule, base.schedule);
  const timezone = validTimezone(cleanText(raw.timezone, 60) || base.timezone);
  const hoursDisplay =
    cleanText(raw.hoursDisplay, 200) ||
    (Object.values(schedule).every((s) => s === null)
      ? "Closed — by appointment only"
      : `Mon–Fri ${schedule[1] ? "9:00 AM – 6:00 PM" : "see website"}, Sat ${schedule[6] ? "10:00 AM – 3:00 PM" : "closed"} (${timezone})`);

  let bookingUrl = cleanText(raw.bookingUrl, 300) || base.bookingUrl;
  try {
    const u = new URL(bookingUrl);
    if (!["https:", "http:"].includes(u.protocol)) bookingUrl = base.bookingUrl;
  } catch {
    bookingUrl = base.bookingUrl;
  }

  const accent = cleanText(raw.accentColor, 20);
  const accentColor = /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : base.accentColor;

  return {
    slug,
    name,
    city: cleanText(raw.city, 80) || base.city,
    timezone,
    tagline: cleanText(raw.tagline, 160) || base.tagline,
    phone: cleanText(raw.phone, 40) || base.phone,
    email: cleanText(raw.email, 120) || base.email,
    hoursDisplay,
    bookingUrl,
    accentColor,
    schedule,
    closedDates,
    bookingPaused: typeof raw.bookingPaused === "boolean" ? raw.bookingPaused : base.bookingPaused,
    bookingPausedMessage: cleanText(raw.bookingPausedMessage, 400) || base.bookingPausedMessage,
    services: services.length ? services : base.services,
    faqs: faqs.length ? faqs : base.faqs,
    notifyEmail: raw.notifyEmail !== undefined ? cleanText(raw.notifyEmail, 200) : base.notifyEmail,
    smsAlertsTo: raw.smsAlertsTo !== undefined ? cleanText(raw.smsAlertsTo, 30) : base.smsAlertsTo,
    googleCalendarId: raw.googleCalendarId !== undefined ? cleanText(raw.googleCalendarId, 200) : base.googleCalendarId,
    active: typeof raw.active === "boolean" ? raw.active : true,
  };
}

export function publicClinic(config: ClinicConfig) {
  const { notifyEmail: _n, smsAlertsTo: _s, googleCalendarId: _g, ...rest } = config;
  void _n; void _s; void _g;
  return rest;
}
