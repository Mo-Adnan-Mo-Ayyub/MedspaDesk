import { business, getBusinessHoursStatus } from "./demo-business";
import { ChatMessage } from "./types";

export type ChatReply = {
  reply: string;
  lead?: {
    name: string;
    phone: string;
    email: string;
    service: string;
    preferredTime: string;
    notes: string;
  };
};

type Field = "service" | "name" | "phone" | "time" | "email" | "notes" | "confirm";
type Step = { field: Field; prompt: string };

const STEPS: Step[] = [
  {
    field: "service",
    prompt: `Which service are you interested in? We offer: ${business.services
      .map((s) => s.name)
      .join(", ")}.`,
  },
  { field: "name", prompt: "Great choice. What's your full name?" },
  {
    field: "phone",
    prompt: "What's the best mobile number to reach you at? (US number, e.g. 305-555-0148)",
  },
  {
    field: "time",
    prompt: "What day and time works best for you? (e.g., \"Tomorrow 2pm\" or \"Saturday morning\")",
  },
  {
    field: "email",
    prompt: "What's your email address? (I'll send the booking details there. You can type 'skip' to skip.)",
  },
  {
    field: "notes",
    prompt: "Anything we should know before your visit? (type 'no' if nothing)",
  },
  { field: "confirm", prompt: "" },
];

export type BookingState = {
  active: boolean;
  stepIndex: number;
  data: {
    service: string;
    name: string;
    phone: string;
    time: string;
    email: string;
    notes: string;
  };
};

export function initialBookingState(): BookingState {
  return {
    active: false,
    stepIndex: 0,
    data: { service: "", name: "", phone: "", time: "", email: "", notes: "" },
  };
}

function normalize(s: string) {
  return s.toLowerCase().trim();
}

function includesAny(text: string, words: string[]) {
  const t = normalize(text);
  return words.some((w) => t.includes(w));
}

function matchesWord(text: string, words: string[]) {
  const t = normalize(text);
  return words.some((w) => {
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(t);
  });
}

function isGreeting(text: string) {
  const t = normalize(text).trim();
  // Match whole-message greetings or messages that start with a greeting
  const greetingPatterns = [
    /^(hi|hello|hey|yo)\b/,
    /^good (morning|afternoon|evening|day)\b/,
    /^(howdy|hiya)\b/,
  ];
  if (greetingPatterns.some((p) => p.test(t))) return true;
  // Very short greeting-only messages like "hi!" "hey there"
  if (t.length <= 20 && matchesWord(t, ["hi", "hello", "hey", "yo", "howdy", "hiya"])) return true;
  return false;
}

function wantsBooking(text: string) {
  const t = normalize(text);
  // explicit booking actions
  if (includesAny(t, ["book", "appointment", "schedule", "reserve", "sign up", "book me"])) return true;
  // "come in" / "set up" / "slot" / "opening" only when not phrased as a question
  const isQuestion = /\?|^(what|when|where|how|do|does|are|is|can|could)\b/.test(t);
  if (!isQuestion && includesAny(t, ["come in", "set up", "slot", "opening", "available"])) return true;
  return false;
}

function asksServices(text: string) {
  return includesAny(text, ["service", "services", "offer", "treatment", "treatments", "menu", "price", "pricing", "cost", "how much", "rate", "rates"]);
}

function asksHours(text: string) {
  return includesAny(text, ["hour", "hours", "open", "close", "closing", "timing", "schedule", "today"]);
}

function asksAvailability(text: string) {
  return includesAny(text, ["availability", "available today", "fully booked", "any openings", "any opening", "slot today", "spots today"]);
}

function asksLocation(text: string) {
  return includesAny(text, ["where", "location", "address", "located", "directions"]);
}

function matchService(text: string): string | null {
  const t = normalize(text);
  for (const s of business.services) {
    const name = s.name.toLowerCase();
    if (t.includes(name) || (name === "botox" && t.includes("botox"))) return s.name;
  }
  if (t.includes("lip") || t.includes("filler")) return "Dermal Fillers";
  if (t.includes("laser")) return "Laser Hair Removal";
  if (t.includes("facial")) return "Hydrafacial";
  if (t.includes("needle")) return "Microneedling";
  if (t.includes("consult")) return "Free Consultation";
  return null;
}

function validPhone(text: string) {
  const trimmed = text.trim();
  // reject letters or invalid characters
  if (/[a-zA-Z]/.test(trimmed)) return false;
  if (!/^[\d\s+\-().+]+$/.test(trimmed)) return false;
  const digits = trimmed.replace(/\D/g, "");
  // US numbers: 10 digits, or 11 starting with 1 (e.g. +1)
  let d = digits;
  if (digits.length === 11 && digits.startsWith("1")) d = digits.slice(1);
  if (d.length !== 10) return false;
  // basic US rules: area code and exchange cannot start with 0 or 1
  if (d[0] === "0" || d[0] === "1") return false;
  if (d[3] === "0" || d[3] === "1") return false;
  // reject obviously fake numbers (all same digit)
  if (/^(\d)\1{9}$/.test(d)) return false;
  // reject simple sequential patterns
  if (d === "1234567890" || d === "0123456789" || d === "9876543210") return false;
  return true;
}

function formatPhone(text: string) {
  const digits = text.replace(/\D/g, "");
  const d = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (d.length === 10) return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
  return text.trim();
}

function validEmail(text: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text.trim());
}

function validName(text: string) {
  const t = text.trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 60) return false;
  // letters, spaces, hyphens, apostrophes, periods only
  if (!/^[a-zA-Z\s'.-]+$/.test(t)) return false;
  // must contain at least 2 letters
  const letters = t.match(/[a-zA-Z]/g) || [];
  if (letters.length < 2) return false;
  // no digits
  if (/\d/.test(t)) return false;
  // require first and last name (at least two words)
  const parts = t.split(" ").filter(Boolean);
  if (parts.length < 2) return false;
  if (parts.some((p) => p.replace(/[^a-zA-Z]/g, "").length < 2)) return false;
  return true;
}

function validTime(text: string) {
  const t = text.trim();
  if (t.length < 3 || t.length > 80) return false;
  // require a day/time hint so we get something actionable
  const hasTimeHint =
    /\d/.test(t) ||
    /\b(tomorrow|today|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun|morning|afternoon|evening|noon|asap|soon|next|week|weekend|anytime)\b/i.test(
      t,
    );
  return hasTimeHint;
}

function servicesList() {
  return business.services
    .map((s) => `• ${s.name} — ${s.price} (${s.duration})`)
    .join("\n");
}

function faqAnswer(text: string): string | null {
  const t = normalize(text);
  for (const f of business.faqs) {
    const words = f.q.toLowerCase().split(/\W+/).filter((w) => w.length > 4);
    const hits = words.filter((w) => t.includes(w)).length;
    if (hits >= 2) return f.a;
  }
  if (t.includes("consult")) return business.faqs[0].a;
  if (t.includes("cancel")) return business.faqs[3].a;
  if (t.includes("new client")) return business.faqs[2].a;
  return null;
}

function summary(data: BookingState["data"]) {
  return [
    `Name: ${data.name}`,
    `Phone: ${data.phone}`,
    `Email: ${data.email || "(not provided)"}`,
    `Service: ${data.service}`,
    `Preferred time: ${data.time}`,
    `Notes: ${data.notes || "None"}`,
  ].join("\n");
}

export function handleMessage(
  messages: ChatMessage[],
  state: BookingState,
): { reply: string; state: BookingState; lead?: ChatReply["lead"] } {
  const last = messages[messages.length - 1];
  const text = (last?.content || "").trim();
  const lower = normalize(text);

  // Handle active booking flow
  if (state.active) {
    const step = STEPS[state.stepIndex];
    const next = { ...state, data: { ...state.data } };

    if (lower === "cancel" || lower === "stop" || lower === "never mind") {
      return {
        reply: "No problem — I've cancelled the booking request. If you need anything else, I'm here to help.",
        state: initialBookingState(),
      };
    }

    switch (step.field) {
      case "service": {
        const svc = matchService(text) || text;
        next.data.service = svc;
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "name": {
        if (!validName(text)) {
          return { reply: "Please enter your full name (for example: Sarah Miller) so we can confirm your appointment.", state };
        }
        next.data.name = text.trim().replace(/\s+/g, " ");
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "phone": {
        if (!validPhone(text)) {
          return {
            reply:
              "That doesn't look like a valid US phone number. Please enter a 10-digit number (e.g., 305-555-0148 or (305) 555-0148).",
            state,
          };
        }
        next.data.phone = formatPhone(text);
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "time": {
        if (!validTime(text)) {
          return {
            reply:
              "Please share a preferred day and time so our team can confirm (for example: \"Tomorrow 2pm\", \"Friday morning\", or \"Next Tuesday at 11:30am\").",
            state,
          };
        }
        next.data.time = text.trim();
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "email": {
        if (lower !== "skip") {
          if (!validEmail(text)) {
            return { reply: "That doesn't look like a valid email address. Please enter a valid email (like name@example.com), or type 'skip'.", state };
          }
          next.data.email = text.trim().toLowerCase();
        }
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "notes": {
        next.data.notes = lower === "no" || lower === "none" || lower === "nope" ? "" : text;
        next.stepIndex++; // move to confirm
        const confirmText =
          `Perfect! Here's your request:\n\n${summary(next.data)}\n\n` +
          `Reply "YES" to submit this request, or "cancel" to stop. Our team will confirm your appointment shortly. ` +
          `You can also book instantly here: ${business.bookingUrl}`;
        return { reply: confirmText, state: next };
      }
      case "confirm": {
        if (includesAny(lower, ["yes", "yep", "yeah", "confirm", "submit", "sure", "ok", "okay"])) {
          const lead = {
            name: next.data.name,
            phone: next.data.phone,
            email: next.data.email,
            service: next.data.service,
            preferredTime: next.data.time,
            notes: next.data.notes,
          };
          return {
            reply:
              `You're all set, ${next.data.name.split(" ")[0]}! 🎉\n\n` +
              `We received your request for **${next.data.service}** (${next.data.time}). ` +
              `Our team will confirm availability and reach out shortly to lock it in. ` +
              `If you'd like, you can also book directly here: ${business.bookingUrl}\n\n` +
              `Anything else I can help with?`,
            state: initialBookingState(),
            lead,
          };
        }
        if (lower === "cancel" || lower === "no") {
          return { reply: "No problem — request cancelled. If you'd like to start over, just say \"book\".", state: initialBookingState() };
        }
        return { reply: "Please reply with \"YES\" to submit your request, or \"cancel\" to stop.", state: next };
      }
    }
  }

  // Non-booking intents: check specific intents BEFORE greeting to avoid false positives
  // (e.g. "your" contains "yo", "which" contains "hi")
  const greeting = isGreeting(text);
  const bookingIntent = wantsBooking(text);
  const servicesIntent = asksServices(text);
  const hoursIntent = asksHours(text);
  const locationIntent = asksLocation(text);
  const svcMention = matchService(text);
  const faq = faqAnswer(text);

  if (bookingIntent) {
    const next: BookingState = { active: true, stepIndex: 0, data: { ...initialBookingState().data } };
    const status = getBusinessHoursStatus();
    const closedNote = !status.open
      ? `\n\nJust a heads up: we're currently closed (${business.hoursDisplay}). I can still take your request now and the team will confirm the exact time when we're back.`
      : "";
    const pausedNote = business.bookingPaused ? `\n\n${business.bookingPausedMessage}` : "";
    if (svcMention) {
      next.data.service = svcMention;
      next.stepIndex = 1; // already got service
      return {
        reply: `Great — I can help you book ${svcMention}.${closedNote}${pausedNote} ${STEPS[1].prompt}`,
        state: next,
      };
    }
    return {
      reply: `I can help you book an appointment.${closedNote}${pausedNote} ${STEPS[0].prompt}`,
      state: next,
    };
  }

  if (hoursIntent || asksAvailability(text)) {
    const status = getBusinessHoursStatus();
    const extra = business.bookingPaused ? `\n\n${business.bookingPausedMessage}` : "";
    return {
      reply: `${status.message}${extra}\n\nWant to request an appointment? Just say "book" and I'll take your details.`,
      state,
    };
  }

  if (servicesIntent) {
    return {
      reply: `Here are our services:\n\n${servicesList()}\n\nWant to book one? Just say "book" and I'll get you set up in under a minute.`,
      state,
    };
  }

  if (locationIntent) {
    return {
      reply: `We're located in ${business.city}. The exact address is shared after booking. Want to schedule a visit? Just say "book".`,
      state,
    };
  }

  if (faq) {
    return { reply: `${faq}\n\nWould you like to book an appointment?`, state };
  }

  if (svcMention) {
    return {
      reply: `We do offer ${svcMention}. Would you like to book it? Reply "book" and I'll get you scheduled.`,
      state,
    };
  }

  if (greeting) {
    return {
      reply:
        `Hi! Welcome to ${business.name} in ${business.city} 👋\n\n` +
        `I can help you with our services, pricing, hours, or book an appointment. How can I help you today?`,
      state,
    };
  }

  return {
    reply:
      `I can help with:\n• Booking an appointment (reply "book")\n• Our services & pricing\n• Hours & location\n\nWhat would you like to know?`,
    state,
  };
}
