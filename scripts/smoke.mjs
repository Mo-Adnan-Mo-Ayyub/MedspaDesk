import assert from "node:assert/strict";
import { spawn } from "node:child_process";

const PORT = Number(process.env.SMOKE_PORT || 3100);
const BASE = `http://127.0.0.1:${PORT}`;
const ADMIN = "smoke-admin-password-987654";
const CRON = "smoke-cron-secret-987654";

let checks = 0;
async function check(name, fn) {
  try {
    await fn();
    checks++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

async function waitForServer(child) {
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error(`Server exited early with code ${child.exitCode}`);
    try {
      const res = await fetch(`${BASE}/`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("Server did not become ready within 30s");
}

const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], {
  cwd: process.cwd(),
  stdio: ["ignore", "pipe", "pipe"],
  env: {
    ...process.env,
    NODE_ENV: "production",
    // Isolate smoke tests from live Supabase / Resend
    SUPABASE_URL: "",
    SUPABASE_SERVICE_ROLE_KEY: "",
    RESEND_API_KEY: "",
    NOTIFY_TO_EMAIL: "",
    TWILIO_ACCOUNT_SID: "",
    TWILIO_AUTH_TOKEN: "",
    TWILIO_FROM_NUMBER: "",
    ADMIN_PASSWORD: ADMIN,
    CLINIC_PASSWORD: "smoke-clinic-password-987654",
    AUTH_SECRET: "smoke-auth-secret-9876543210abcdef",
    CRON_SECRET: CRON,
    NEXT_PUBLIC_BASE_URL: BASE,
  },
});
let logs = "";
child.stdout.on("data", (d) => (logs += d.toString()));
child.stderr.on("data", (d) => (logs += d.toString()));

try {
  await waitForServer(child);

  await check("landing page renders clean copy", async () => {
    const res = await fetch(`${BASE}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /MedspaDesk/);
    assert.match(html, /Glow Aesthetics Med Spa/);
    assert.equal(html.includes("\uFFFD"), false, "mojibake found");
    assert.equal(html.includes("dYZ"), false, "corrupted token found");
  });

  await check("public config hides private fields", async () => {
    const res = await fetch(`${BASE}/api/public/clinic?slug=glow-aesthetics-demo`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.clinic.slug, "glow-aesthetics-demo");
    assert.equal("notifyEmail" in data.clinic, false);
    assert.equal("smsAlertsTo" in data.clinic, false);
  });

  await check("widget, embed loader, robots, login render", async () => {
    for (const path of ["/widget?clinic=glow-aesthetics-demo", "/embed.js", "/robots.txt", "/login"]) {
      const res = await fetch(`${BASE}${path}`);
      assert.equal(res.status, 200, `${path} returned ${res.status}`);
    }
    const js = await (await fetch(`${BASE}/embed.js`)).text();
    assert.match(js, /data-clinic/);
  });

  await check("availability API returns slots", async () => {
    const res = await fetch(`${BASE}/api/clinic/availability?slug=glow-aesthetics-demo&date=2026-12-28`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.ok(Array.isArray(data.slots));
    assert.ok(data.slots.length > 0);
    assert.equal(data.liveCalendarSync, false);
  });

  await check("lead POST validation rejects bad input", async () => {
    const bad = [
      { name: "6tdim dime", phone: "305-555-0148", service: "Botox", preferredTime: "Tomorrow 2pm" },
      { name: "Sarah Miller", phone: "986456377u", service: "Botox", preferredTime: "Tomorrow 2pm" },
      { name: "Sarah Miller", phone: "305-555-0148", service: "Botox", preferredTime: "yes bla bla" },
      { name: "Sarah Miller", phone: "305-555-0148", service: "Botox", preferredTime: "Tomorrow 2pm", email: "bad@" },
    ];
    for (const body of bad) {
      const res = await fetch(`${BASE}/api/leads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(res.status, 400, `Expected 400 for ${JSON.stringify(body)}`);
    }
  });

  let leadId = "";
  await check("valid lead POST saves lead, transcript and after-hours flag", async () => {
    const res = await fetch(`${BASE}/api/leads`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Smoke Test Lead",
        phone: "(305) 555-0177",
        email: "smoke@example.com",
        service: "Botox",
        preferredTime: "Tomorrow 2pm",
        notes: "Automated smoke test",
        clinicSlug: "glow-aesthetics-demo",
        smsConsent: true,
        source: "embedded-widget",
        transcript: [{ role: "user", content: "book" }, { role: "assistant", content: "Which service?" }],
      }),
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.ok(data.lead.id);
    assert.equal(data.lead.source, "embedded-widget");
    assert.equal(data.lead.smsConsent, true);
    assert.equal(data.lead.followupStage, "lead_5m");
    assert.equal(data.lead.transcript.length, 2);
    leadId = data.lead.id;
  });

  await check("dashboard and lead APIs require auth", async () => {
    const api = await fetch(`${BASE}/api/leads`);
    assert.equal(api.status, 401);
    const page = await fetch(`${BASE}/dashboard`, { redirect: "manual" });
    assert.equal(page.status, 307);
    assert.match(page.headers.get("location") || "", /\/login/);
    const clinics = await fetch(`${BASE}/clinics`, { redirect: "manual" });
    assert.equal(clinics.status, 307);
  });

  let cookie = "";
  await check("login rejects wrong password and accepts admin", async () => {
    const bad = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: "wrong" }),
    });
    assert.equal(bad.status, 401);
    const good = await fetch(`${BASE}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: ADMIN }),
    });
    assert.equal(good.status, 200);
    cookie = (good.headers.get("set-cookie") || "").split(";")[0];
    assert.match(cookie, /medspadesk_session=/);
  });

  await check("authenticated dashboard, leads list, PATCH and CSV export", async () => {
    const dash = await fetch(`${BASE}/dashboard`, { headers: { Cookie: cookie } });
    assert.equal(dash.status, 200);
    const html = await dash.text();
    assert.match(html, /After-hours revenue recovered/);
    assert.match(html, /Smoke Test Lead/);

    const list = await fetch(`${BASE}/api/leads`, { headers: { Cookie: cookie } });
    assert.equal(list.status, 200);
    const data = await list.json();
    assert.ok(data.leads.some((l) => l.id === leadId));

    const patch = await fetch(`${BASE}/api/leads`, {
      method: "PATCH",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        id: leadId,
        status: "booked",
        confirmedValue: 300,
        appointmentAt: "2026-12-29T18:00:00.000Z",
        internalNotes: "Confirmed by phone",
      }),
    });
    assert.equal(patch.status, 200);
    const updated = await patch.json();
    assert.equal(updated.lead.status, "booked");
    assert.equal(updated.lead.confirmedValue, 300);
    assert.equal(updated.lead.followupStage, "reminder_24h");

    const csv = await fetch(`${BASE}/api/leads/export`, { headers: { Cookie: cookie } });
    assert.equal(csv.status, 200);
    assert.match(await csv.text(), /Smoke Test Lead/);
  });

  await check("clinic CRUD (admin only)", async () => {
    const create = await fetch(`${BASE}/api/clinics`, {
      method: "POST",
      headers: { Cookie: cookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Smoke Clinic",
        slug: "smoke-clinic",
        city: "Austin, TX",
        services: [{ name: "Hydrafacial", price: "$199", duration: "45 min", value: 199 }],
      }),
    });
    assert.equal(create.status, 201);
    const configRes = await fetch(`${BASE}/api/public/clinic?slug=smoke-clinic`);
    assert.equal(configRes.status, 200);
    assert.equal((await configRes.json()).clinic.name, "Smoke Clinic");
    const del = await fetch(`${BASE}/api/clinics/smoke-clinic`, { method: "DELETE", headers: { Cookie: cookie } });
    assert.equal(del.status, 200);
  });

  await check("cron endpoint requires secret", async () => {
    const bad = await fetch(`${BASE}/api/cron/followups`);
    assert.equal(bad.status, 401);
    const good = await fetch(`${BASE}/api/cron/followups`, { headers: { Authorization: `Bearer ${CRON}` } });
    assert.equal(good.status, 200);
    const data = await good.json();
    assert.equal(data.ok, true);
  });

  console.log(`HTTP smoke tests passed (${checks})`);
} catch (err) {
  console.error("Server logs:\n" + logs.slice(-4000));
  throw err;
} finally {
  child.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
  if (child.exitCode === null) child.kill("SIGKILL");
}
