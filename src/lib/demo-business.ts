import { ClinicConfig, DEMO_CLINIC } from "./clinic-shared";

/** Backwards-compatible demo clinic export. Prefer ClinicConfig throughout new code. */
export const business = DEMO_CLINIC;

export function getServiceValue(serviceName: string, config: ClinicConfig = DEMO_CLINIC): number {
  const s = config.services.find((x) => x.name.toLowerCase() === serviceName.toLowerCase());
  return s?.value ?? 0;
}

export function getBusinessHoursStatus(
  now = new Date(),
  config: ClinicConfig = DEMO_CLINIC,
): { open: boolean; message: string; dayKey: string } {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: config.timezone,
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
  let hour = parseInt(get("hour"), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(get("minute"), 10);
  const y = get("year");
  const m = get("month");
  const d = get("day");
  const dayKey = `${y}-${m}-${d}`;

  const dayMap: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  const dow = dayMap[get("weekday")] ?? now.getDay();

  if (config.closedDates.includes(dayKey)) {
    return {
      open: false,
      message: `We're closed today for a special closure. Our normal hours are: ${config.hoursDisplay}.`,
      dayKey,
    };
  }

  const sched = config.schedule[dow];
  if (!sched) {
    return {
      open: false,
      message: `We're currently closed. Our hours are: ${config.hoursDisplay}.`,
      dayKey,
    };
  }

  const nowMins = hour * 60 + minute;
  const [oh, om] = sched.open.split(":").map(Number);
  const [ch, cm] = sched.close.split(":").map(Number);
  const openMins = oh * 60 + om;
  const closeMins = ch * 60 + cm;

  if (nowMins >= openMins && nowMins < closeMins) {
    return {
      open: true,
      message: `We're open now. Hours today: ${format12(oh, om)} – ${format12(ch, cm)}.`,
      dayKey,
    };
  }
  return {
    open: false,
    message: `We're currently closed. Our hours are: ${config.hoursDisplay}.`,
    dayKey,
  };
}

function format12(h: number, m: number) {
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
}
