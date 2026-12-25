import { ClinicConfig, DEMO_CLINIC } from "./clinic-shared";
import { getBusinessHoursStatus, getServiceValue } from "./demo-business";
import { ChatMessage } from "./types";
import { formatPhone, isValidEmail, isValidName, isValidPhone, isValidTime } from "./validation";

export type ChatLead = {
  name: string;
  phone: string;
  email: string;
  service: string;
  preferredTime: string;
  notes: string;
  smsConsent: boolean;
};

export type ChatReply = { reply: string; lead?: ChatLead };

type Field = "service" | "name" | "phone" | "time" | "email" | "notes" | "sms" | "confirm";
type Step = { field: Field; prompt: string };

export function bookingSteps(config: ClinicConfig = DEMO_CLINIC): Step[] {
  return [
    {
      field: "service",
      prompt: `Which service are you interested in? We offer: ${config.services.map((s) => s.name).join(", ")}.`,
    },
    { field: "name", prompt: "Great choice. What's your full name?" },
    {
      field: "phone",
      prompt: "What's the best mobile number to reach you at? (US number, e.g. 305-555-0148)",
    },
    {
      field: "time",
      prompt: 'What day and time works best for you? (e.g., "Tomorrow 2pm" or "Saturday morning")',
    },
    {
      field: "email",
      prompt: "What's your email address? (I'll send the booking details there. You can type 'skip' to skip.)",
    },
    {
      field: "notes",
      prompt: "Anything we should know before your visit? (type 'no' if nothing)",
    },
    {
      field: "sms",
      prompt:
        'May we text you a quick appointment reminder? Reply "YES" or "NO" (standard message rates may apply).',
    },
    { field: "confirm", prompt: "" },
  ];
}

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
    smsConsent: boolean;
  };
};

export function initialBookingState(): BookingState {
  return {
    active: false,
    stepIndex: 0,
    data: { service: "", name: "", phone: "", time: "", email: "", notes: "", smsConsent: false },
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
  const greetingPatterns = [/^(hi|hello|hey|yo)\b/, /^good (morning|afternoon|evening|day)\b/, /^(howdy|hiya)\b/];
  if (greetingPatterns.some((p) => p.test(t))) return true;
  if (t.length <= 20 && matchesWord(t, ["hi", "hello", "hey", "yo", "howdy", "hiya"])) return true;
  return false;
}

function wantsBooking(text: string) {
  const t = normalize(text);
  if (includesAny(t, ["book", "appointment", "schedule", "reserve", "sign up"])) return true;
  const isQuestion = /\?|^(what|when|where|how|do|does|are|is|can|could|any)\b/.test(t);
  if (!isQuestion && includesAny(t, ["come in", "set up", "slot", "opening", "available"])) return true;
  return false;
}

function asksServices(text: string) {
  return includesAny(text, [
    "service",
    "services",
    "offer",
    "treatment",
    "treatments",
    "menu",
    "price",
    "pricing",
    "cost",
    "how much",
    "rate",
    "rates",
  ]);
}

function asksHours(text: string) {
  return includesAny(text, ["hour", "hours", "open", "close", "closing", "timing", "schedule", "today"]);
}

function asksAvailability(text: string) {
  return includesAny(text, [
    "availability",
    "available",
    "fully booked",
    "any openings",
    "any opening",
    "slot today",
    "spots today",
  ]);
}

function asksLocation(text: string) {
  return includesAny(text, ["where", "location", "address", "located", "directions"]);
}

function matchService(text: string, config: ClinicConfig): string | null {
  const t = normalize(text);
  for (const s of config.services) {
    if (t.includes(s.name.toLowerCase())) return s.name;
  }
  if (t.includes("lip") || t.includes("filler")) {
    return config.services.find((s) => /filler/i.test(s.name))?.name || null;
  }
  if (t.includes("laser")) return config.services.find((s) => /laser/i.test(s.name))?.name || null;
  if (t.includes("facial")) return config.services.find((s) => /facial/i.test(s.name))?.name || null;
  if (t.includes("needle")) return config.services.find((s) => /microneedle/i.test(s.name))?.name || null;
  if (t.includes("consult")) return config.services.find((s) => /consult/i.test(s.name))?.name || null;
  return null;
}

function servicesList(config: ClinicConfig) {
  return config.services.map((s) => `• ${s.name} — ${s.price} (${s.duration})`).join("\n");
}

function faqAnswer(text: string, config: ClinicConfig): string | null {
  const t = normalize(text);
  for (const f of config.faqs) {
    const words = f.q.toLowerCase().split(/\W+/).filter((w) => w.length > 4);
    const hits = words.filter((w) => t.includes(w)).length;
    if (hits >= 2) return f.a;
  }
  if (t.includes("consult") && config.faqs[0]) return config.faqs[0].a;
  if (t.includes("cancel") && config.faqs[3]) return config.faqs[3].a;
  if (t.includes("new client") && config.faqs[2]) return config.faqs[2].a;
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
    `Appointment text reminders: ${data.smsConsent ? "Yes" : "No"}`,
  ].join("\n");
}

export function handleMessage(
  messages: ChatMessage[],
  state: BookingState,
  config: ClinicConfig = DEMO_CLINIC,
): { reply: string; state: BookingState; lead?: ChatLead } {
  const STEPS = bookingSteps(config);
  const last = messages[messages.length - 1];
  const text = (last?.content || "").trim();
  const lower = normalize(text);

  if (state.active) {
    const step = STEPS[Math.min(state.stepIndex, STEPS.length - 1)];
    const next = { ...state, data: { ...state.data } };

    if (lower === "cancel" || lower === "stop" || lower === "never mind") {
      return {
        reply: "No problem — I've cancelled the booking request. If you need anything else, I'm here to help.",
        state: initialBookingState(),
      };
    }

    switch (step.field) {
      case "service": {
        const svc = matchService(text, config) || text.trim().slice(0, 80);
        if (svc.length < 2) {
          return { reply: "Which service would you like? Please choose from our list.", state };
        }
        next.data.service = svc;
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "name": {
        if (!isValidName(text)) {
          return { reply: "Please enter your full name (for example: Sarah Miller) so we can confirm your appointment.", state };
        }
        next.data.name = text.trim().replace(/\s+/g, " ");
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "phone": {
        if (!isValidPhone(text)) {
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
        if (!isValidTime(text)) {
          return {
            reply:
              'Please share a preferred day and time so our team can confirm (for example: "Tomorrow 2pm", "Friday morning", or "Next Tuesday at 11:30am").',
            state,
          };
        }
        next.data.time = text.trim();
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "email": {
        if (lower !== "skip") {
          if (!isValidEmail(text)) {
            return { reply: "That doesn't look like a valid email address. Please enter a valid email (like name@example.com), or type 'skip'.", state };
          }
          next.data.email = text.trim().toLowerCase();
        }
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "notes": {
        next.data.notes = ["no", "none", "nope", "skip"].includes(lower) ? "" : text.slice(0, 500);
        next.stepIndex++;
        return { reply: STEPS[next.stepIndex].prompt, state: next };
      }
      case "sms": {
        if (["yes", "yep", "yeah", "sure", "ok", "okay"].some((w) => lower.includes(w))) {
          next.data.smsConsent = true;
        } else if (["no", "nope", "skip", "don't", "dont"].some((w) => lower.includes(w))) {
          next.data.smsConsent = false;
        } else {
          return { reply: 'Please reply "YES" or "NO" so we know whether to text you a reminder.', state };
        }
        next.stepIndex++;
        const confirmText =
          `Perfect! Here's your request:\n\n${summary(next.data)}\n\n` +
          'Reply "YES" to submit this request, or "cancel" to stop. Our team will confirm your appointment shortly. ' +
          `You can also book instantly here: ${config.bookingUrl}`;
        return { reply: confirmText, state: next };
      }
      case "confirm": {
        if (includesAny(lower, ["yes", "yep", "yeah", "confirm", "submit", "sure", "ok", "okay"])) {
          const lead: ChatLead = {
            name: next.data.name,
            phone: next.data.phone,
            email: next.data.email,
            service: next.data.service,
            preferredTime: next.data.time,
            notes: next.data.notes,
            smsConsent: next.data.smsConsent,
          };
          return {
            reply:
              `You're all set, ${next.data.name.split(" ")[0]}!\n\n` +
              `We received your request for **${next.data.service}** (${next.data.time}). ` +
              `Our team will confirm availability and reach out shortly to lock it in. ` +
              `If you'd like, you can also book directly here: ${config.bookingUrl}\n\n` +
              "Anything else I can help with?",
            state: initialBookingState(),
            lead,
          };
        }
        if (lower === "cancel" || lower === "no") {
          return { reply: 'No problem — request cancelled. If you\'d like to start over, just say "book".', state: initialBookingState() };
        }
        return { reply: 'Please reply with "YES" to submit your request, or "cancel" to stop.', state: next };
      }
    }
  }

  // Check specific intents before greetings to avoid substring false positives ("your" contains "yo").
  const greeting = isGreeting(text);
  const bookingIntent = wantsBooking(text);
  const servicesIntent = asksServices(text);
  const hoursIntent = asksHours(text);
  const availabilityIntent = asksAvailability(text);
  const locationIntent = asksLocation(text);
  const svcMention = matchService(text, config);
  const faq = faqAnswer(text, config);

  if (hoursIntent || availabilityIntent) {
    const status = getBusinessHoursStatus(new Date(), config);
    const extra = config.bookingPaused ? `\n\n${config.bookingPausedMessage}` : "";
    const link = ` You can also book directly here: ${config.bookingUrl}`;
    return {
      reply: `${status.message}${extra}\n\nWant to request an appointment? Just say "book" and I'll take your details.${link}`,
      state,
    };
  }

  if (bookingIntent) {
    const next: BookingState = { active: true, stepIndex: 0, data: initialBookingState().data };
    const status = getBusinessHoursStatus(new Date(), config);
    const closedNote = !status.open
      ? `\n\nJust a heads up: we're currently closed (${config.hoursDisplay}). I can still take your request now and the team will confirm the exact time when we're back.`
      : "";
    const pausedNote = config.bookingPaused ? `\n\n${config.bookingPausedMessage}` : "";
    if (svcMention) {
      next.data.service = svcMention;
      next.stepIndex = 1;
      return {
        reply: `Great — I can help you book ${svcMention}.${closedNote}${pausedNote} ${bookingSteps(config)[1].prompt}`,
        state: next,
      };
    }
    return {
      reply: `I can help you book an appointment.${closedNote}${pausedNote} ${bookingSteps(config)[0].prompt}`,
      state: next,
    };
  }

  if (servicesIntent) {
    return {
      reply: `Here are our services:\n\n${servicesList(config)}\n\nWant to book one? Just say "book" and I'll get you set up in under a minute.`,
      state,
    };
  }

  if (locationIntent) {
    return {
      reply: `We're located in ${config.city}. The exact address is shared after booking. Want to schedule a visit? Just say "book".`,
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
        `Hi! Welcome to ${config.name} in ${config.city}. I'm the assistant here — I can answer questions or book your appointment in under a minute. How can I help?`,
      state,
    };
  }

  return {
    reply:
      'I can help with:\n• Booking an appointment (reply "book")\n• Our services & pricing\n• Hours & location\n\nWhat would you like to know?',
    state,
  };
}

export function getChatServiceValue(service: string, config: ClinicConfig = DEMO_CLINIC) {
  return getServiceValue(service, config);
}
