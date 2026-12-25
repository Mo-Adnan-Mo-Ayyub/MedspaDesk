export const business = {
  name: "Glow Aesthetics Med Spa",
  city: "Miami, FL",
  timezone: "America/New_York", // clinic's local timezone (IANA)
  tagline: "Look refreshed. Feel confident.",
  phone: "(305) 555-0148",
  email: "hello@glowaesthetics.demo",
  hoursDisplay: "Mon–Fri 9:00 AM – 6:00 PM, Sat 10:00 AM – 3:00 PM (Sun closed)",
  bookingUrl: "https://calendly.com/your-clinic/consult", // replace with your real booking link

  // Weekly schedule (0=Sun ... 6=Sat). Times are 24h "HH:MM" in the clinic timezone.
  schedule: {
    0: null, // Sun closed
    1: { open: "09:00", close: "18:00" },
    2: { open: "09:00", close: "18:00" },
    3: { open: "09:00", close: "18:00" },
    4: { open: "09:00", close: "18:00" },
    5: { open: "09:00", close: "18:00" },
    6: { open: "10:00", close: "15:00" },
  } as Record<number, { open: string; close: string } | null>,

  // Closed dates (YYYY-MM-DD) for holidays/special closures
  closedDates: [] as string[],

  // When true, the bot tells visitors bookings are paused (still captures leads)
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
};

export function getServiceValue(serviceName: string): number {
  const s = business.services.find((x) => x.name.toLowerCase() === serviceName.toLowerCase());
  return s?.value ?? 0;
}

export function getBusinessHoursStatus(now = new Date()): { open: boolean; message: string } {
  // compute time in clinic timezone
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: business.timezone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  const parts = fmt.formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "";
  const hour = parseInt(get("hour"), 10);
  const minute = parseInt(get("minute"), 10);
  const y = get("year");
  const m = get("month");
  const d = get("day");
  const dateKey = `${y}-${m}-${d}`; // YYYY-MM-DD

  // day of week (0 Sun..6 Sat) from the date in that timezone
  const dayStr = get("weekday");
  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dow = dayMap[dayStr] ?? now.getDay();

  if (business.closedDates.includes(dateKey)) {
    return { open: false, message: `We're closed today for a special closure. Our normal hours are: ${business.hoursDisplay}.` };
  }

  const sched = business.schedule[dow];
  if (!sched) {
    return { open: false, message: `We're currently closed. Our hours are: ${business.hoursDisplay}.` };
  }

  const nowMins = hour * 60 + minute;
  const [oh, om] = sched.open.split(":").map(Number);
  const [ch, cm] = sched.close.split(":").map(Number);
  const openMins = oh * 60 + om;
  const closeMins = ch * 60 + cm;

  if (nowMins >= openMins && nowMins < closeMins) {
    return { open: true, message: `We're open now. Hours today: ${format12(oh, om)} – ${format12(ch, cm)}.` };
  }
  return { open: false, message: `We're currently closed. Our hours are: ${business.hoursDisplay}.` };
}

function format12(h: number, m: number) {
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}
