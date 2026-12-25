import assert from "assert";
import { handleMessage, initialBookingState } from "../src/lib/chat";
import { DEMO_CLINIC, publicClinic, sanitizeClinicConfig } from "../src/lib/clinic-shared";
import { getBusinessHoursStatus, getServiceValue } from "../src/lib/demo-business";
import { ChatMessage } from "../src/lib/types";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

function run(messages: string[], state = initialBookingState(), config = DEMO_CLINIC) {
  const chat: ChatMessage[] = messages.map((content) => ({ role: "user", content }));
  return handleMessage(chat, state, config);
}

test("greeting does not trigger booking or FAQ incorrectly", () => {
  const r = run(["hi"]);
  assert.match(r.reply, /Welcome to Glow Aesthetics/);
  assert.equal(r.state.active, false);
  const r2 = run(["What are your hours?"]);
  assert.match(r2.reply, /open now|currently closed/i);
  assert.equal(r2.state.active, false);
});

test("services & pricing intent", () => {
  const r = run(["What services do you offer?"]);
  assert.match(r.reply, /Botox/);
  assert.match(r.reply, /Hydrafacial/);
});

test("booking flow validates every field", () => {
  let state = run(["book"]).state;
  assert.equal(state.active, true);
  assert.equal(state.stepIndex, 0);

  let r = run(["Botox"], state);
  state = r.state;
  assert.equal(state.data.service, "Botox");

  r = run(["6tdim dime"], state);
  assert.equal(r.state.stepIndex, state.stepIndex);
  assert.match(r.reply, /full name/i);

  r = run(["Sarah Miller"], state);
  state = r.state;
  assert.equal(state.data.name, "Sarah Miller");

  r = run(["986456377u"], state);
  assert.match(r.reply, /valid US phone/i);

  r = run(["305-555-0148"], state);
  state = r.state;
  assert.equal(state.data.phone, "(305) 555-0148");

  r = run(["yes bla bla"], state);
  assert.match(r.reply, /preferred day and time/i);

  r = run(["Tomorrow 2pm"], state);
  state = r.state;
  assert.equal(state.data.time, "Tomorrow 2pm");

  r = run(["not-an-email"], state);
  assert.match(r.reply, /valid email/i);

  r = run(["skip"], state);
  state = r.state;

  r = run(["no"], state);
  state = r.state;

  r = run(["maybe"], state);
  assert.match(r.reply, /YES.*NO/);

  r = run(["YES"], state);
  state = r.state;
  assert.match(r.reply, /Here's your request/);
  assert.match(r.reply, /Appointment text reminders: Yes/);

  r = run(["YES"], state);
  assert.ok(r.lead, "lead should be emitted");
  assert.equal(r.lead?.name, "Sarah Miller");
  assert.equal(r.lead?.phone, "(305) 555-0148");
  assert.equal(r.lead?.service, "Botox");
  assert.equal(r.lead?.smsConsent, true);
  assert.equal(r.state.active, false);
});

test("SMS consent decline is honored", () => {
  let state = run(["book Hydrafacial"]).state;
  assert.equal(state.stepIndex, 1);
  state = run(["Emily Clark"], state).state;
  state = run(["305-555-0199"], state).state;
  state = run(["Friday morning"], state).state;
  state = run(["skip"], state).state;
  state = run(["no"], state).state;
  state = run(["NO"], state).state;
  const r = run(["yes"], state);
  assert.equal(r.lead?.smsConsent, false);
});

test("multi-clinic config drives chat, hours, and values", () => {
  const custom = sanitizeClinicConfig({
    name: "Austin Glow Aesthetics",
    slug: "austin-glow",
    city: "Austin, TX",
    timezone: "America/Chicago",
    hoursDisplay: "Tue–Sat 10:00 AM – 7:00 PM",
    services: [{ name: "Chemical Peel", price: "$149", duration: "30 min", value: 149 }],
    faqs: [{ q: "Do you offer parking?", a: "Yes, free parking on site." }],
    schedule: { 0: null, 1: null, 2: { open: "10:00", close: "19:00" }, 3: { open: "10:00", close: "19:00" }, 4: { open: "10:00", close: "19:00" }, 5: { open: "10:00", close: "19:00" }, 6: { open: "10:00", close: "19:00" } },
    bookingUrl: "https://calendly.com/austin-glow/consult",
    notifyEmail: "secret@austin.com",
  });
  assert.ok(custom);
  const greeting = run(["hello"], initialBookingState(), custom!);
  assert.match(greeting.reply, /Austin Glow Aesthetics/);
  assert.match(greeting.reply, /Austin, TX/);
  const svc = run(["services"], initialBookingState(), custom!);
  assert.match(svc.reply, /Chemical Peel/);
  assert.doesNotMatch(svc.reply, /Botox/);
  assert.equal(getServiceValue("Chemical Peel", custom!), 149);
  const status = getBusinessHoursStatus(new Date("2026-12-28T18:00:00Z"), custom!); // Monday 12:00 CST, closed
  assert.equal(status.open, false);
  const pub = publicClinic(custom!);
  assert.equal("notifyEmail" in pub, false);
  assert.equal(pub.slug, "austin-glow");
});

test("closed dates and booking pause are respected", () => {
  const cfg = sanitizeClinicConfig({ ...DEMO_CLINIC, closedDates: ["2026-12-25"] })!;
  const closed = getBusinessHoursStatus(new Date("2026-12-25T15:00:00Z"), cfg); // 10am EST
  assert.equal(closed.open, false);
  assert.match(closed.message, /special closure/);
  const paused = sanitizeClinicConfig({ ...DEMO_CLINIC, bookingPaused: true })!;
  assert.match(run(["book"], initialBookingState(), paused).reply, /fully booked/i);
});

console.log(`Chat/config unit tests passed (${passed})`);
