#!/usr/bin/env node
/**
 * Controlled staggered send for the 300-email volume test.
 *
 * Sends verified public med-spa emails from scripts/outreach/volume-verified.json
 * through Brevo with unique plain-text copy, dedupe against all prior sends and
 * suppressions, business-hours guardrails, and pacing that protects deliverability
 * and keeps open/click measurements trustworthy.
 *
 * Usage:
 *   node scripts/outreach/volume-send.mjs --dry-run
 *   node scripts/outreach/volume-send.mjs --limit 300 --interval 3 --daily-cap 100
 */
import fs from 'fs';
import path from 'path';
import { countSentOnIstDay, istDateOf, getBrevoQuota, remainingAllowed, SHARED_DAILY_CAP } from '../jobs/quota.mjs';

const ROOT = process.cwd();
const LOG = path.join(ROOT, 'data', 'outreach-log.json');
const SUPP = path.join(ROOT, 'data', 'outreach-suppression.json');
const STATE = path.join(ROOT, 'scripts', 'outreach', 'state');
const VOLUME = path.join(ROOT, 'scripts', 'outreach', 'volume-verified.json');
const RESULT_LOG = path.join(ROOT, 'data', 'volume-send.log');

function loadEnv() {
  const p = path.join(ROOT, '.env.local');
  if (!fs.existsSync(p)) throw new Error('.env.local not found');
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  if (!v || v.startsWith('--')) return 'true';
  return v;
}
function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return f; } }
function writeJson(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
}
function norm(e) { return (e || '').toLowerCase().trim(); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function esc(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
function toHtml(text) {
  const linkify = s => s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]])/g, '<a href="$1" style="color:#0b57d0">$1</a>');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#111">${esc(text).split(/\n{2,}/).map(p => `<p>${linkify(p.replace(/\n/g, '<br>'))}</p>`).join('')}</div>`;
}
function etParts(d = new Date()) {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d);
  const o = Object.fromEntries(p.map(x => [x.type, x.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, hour: Number(o.hour), minute: Number(o.minute), weekday: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(d) };
}
function nextBusinessWindow() {
  const d = new Date(Date.now() + 60000);
  for (let i = 0; i < 96; i++) {
    const t = etParts(d);
    if (!['Sat', 'Sun'].includes(t.weekday) && t.hour >= 8 && t.hour < 17) return d;
    d.setMinutes(d.getMinutes() + 15);
  }
  return new Date(Date.now() + 3600000);
}
function countSentToday(log) {
  const today = new Date().toISOString().slice(0, 10);
  return log.filter(l => l.status === 'sent' && (l.at || '').slice(0, 10) === today).length;
}
function cleanClinic(s) {
  return String(s || '').replace(/&#\d+;|&#x[0-9a-f]+;|&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}
const DIRECTORY_HOSTS = new Set(['threebestrated.com','spagrades.com','welil.com','yelp.com','bookings.withcherry.com','facebook.com']);
function isDirectory(url) {
  try { return DIRECTORY_HOSTS.has(new URL(url || '').hostname.replace(/^www\./, '')); } catch { return false; }
}
// First-email variants: unique subject/opening/angle per recipient (hash-rotated),
// no prices or money figures in the first touch. Variant id is logged per send
// so opens/clicks/replies can be compared by angle later.
const DEMO_LINK = 'https://medspa-desk.vercel.app/';
function variantIndex(seedStr, n) {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
  return h % n;
}
const SIGNOFF = `\n\nAdnan | MedspaDesk\nReply "stop" and I won't email again.`;
const EMAIL_VARIANTS = [
  ({ clinic, city, link }) => ({
    subject: `Who answers ${clinic}'s site at 9 PM?`,
    text: `Hi ${clinic} team - quick question: who answers website questions${city} after the front desk closes?

MedspaDesk is a small website helper that answers common questions at any hour, captures the visitor's name, phone, treatment and preferred time, and alerts your team right away. You confirm every slot yourselves - nothing is auto-booked.

I can put a version together for ${clinic} so you can judge it on the real requests it catches. If it's not useful, we simply stop.

See a live example here: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `${clinic} - who catches evening messages?`,
    text: `Hi ${clinic} team - most people look into treatments in the evening, then move on if nobody replies. That quiet gap after close is where good inquiries go cold.

MedspaDesk sits on your website and answers right away, day or night. It gathers the visitor's name, phone, treatment and preferred time, then alerts your team. Every booking stays under your control.

Open to me setting one up for ${clinic} to try on your real traffic?

Here's a live example: ${link}${SIGNOFF}`
  }),
  ({ clinic, cityName, link }) => ({
    subject: cityName ? `Late-night visitors ${cityName}` : `Your late-night visitors`,
    text: `Hi ${clinic} team - treatment research usually happens at night, but the answer comes the next morning. By then, plenty of people have already booked somewhere else.

That's the gap MedspaDesk fills: instant answers on your site at any hour, and it captures name, phone, treatment and preferred time for your team to follow up. Your staff still confirms every slot.

Want me to show you what a version for ${clinic} would look like? You can see the live demo here: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `Weekend questions for ${clinic}`,
    text: `Hi ${clinic} team - when someone asks about availability or treatment options on a Saturday, how quickly do they hear back?

MedspaDesk replies instantly on your website whenever the desk is closed, collects the person's details and preferred time, and alerts your team to confirm. Nothing gets booked without your approval.

Happy to set up a trial version for ${clinic} - just reply and I'll configure your treatments and hours. Live demo: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `A quick idea for ${clinic}'s front desk`,
    text: `Hi ${clinic} team - your front desk has plenty to handle during the day. The weak spot is after close, when website questions sit unanswered until morning.

MedspaDesk answers those questions on your site right away and passes your team a tidy request: name, phone, treatment, preferred time. You stay in charge of confirming.

Worth a look? I can set it up for ${clinic} and nothing goes live without your okay. Here's the demo: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `How fast does ${clinic} reply after close?`,
    text: `Hi ${clinic} team - patients often compare two or three clinics over a single evening and go with whoever answered first.

MedspaDesk makes ${clinic} the fast answer: it responds on your website at any hour, captures the details that matter, and alerts your team. Confirming appointments remains entirely yours.

I can configure one around ${clinic}'s treatments and hours. Want to see it in action? ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `${clinic}'s contact form after hours`,
    text: `Hi ${clinic} team - a contact form helps little at 10 PM when the reply arrives tomorrow. Answering right away keeps the conversation, and the booking, alive.

MedspaDesk chats with visitors on your site, answers the common questions, and sends your team the person's name, phone, treatment and preferred time. Your team confirms every booking personally.

Want me to build one for ${clinic}? No pressure either way. Live example: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `A 9 PM question for ${clinic}`,
    text: `Hi ${clinic} team - picture a visitor asking about a treatment at 9 PM. Right now that message probably waits until morning, if they don't drift elsewhere first.

MedspaDesk answers on your website around the clock and forwards your team a complete request to confirm or adjust. Simple for the visitor, tidy for your desk.

Interested? I can set this up for ${clinic} so evening requests reach you with all the details filled in. Take a look: ${link}${SIGNOFF}`
  }),
  // Bold angles (added after 310 sends produced clicks but zero replies):
  // owner pain, loss frame, tonight test, founder scarcity. One-word YES reply lowers friction to near zero.
  ({ clinic, link }) => ({
    subject: `${clinic} - still answering DMs at midnight?`,
    text: `Hi ${clinic} team - I keep seeing the same thing with med spa owners: a full day of treatments, then answering patient messages late at night. You didn't build ${clinic} to be a 24/7 inbox.

MedspaDesk answers your website's after-hours questions instantly and hands your team tidy requests - name, phone, treatment, preferred time - to confirm in the morning. You stay in control of every booking.

Reply YES (one word is enough) and I'll build your personalized preview for ${clinic} and send it over. Or peek at a live one here: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `After 6pm, ${clinic} is closed on the internet`,
    text: `Hi ${clinic} team - here's the uncomfortable part: your ads, Google profile and Instagram send people to your website all day... then at closing time your website goes silent. Evening visitors ask, hear nothing, and book elsewhere by morning.

MedspaDesk keeps ${clinic} answering instantly all night and captures the request for your team. Nothing is confirmed without you.

Reply YES and I'll build your ${clinic} preview today. You can also see it live here: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `Test your own site tonight at 9pm`,
    text: `Hi ${clinic} team - try this tonight: open ${clinic}'s website at 9pm on your phone and ask a question, like a first-time visitor would. Nothing answers back. That silence is exactly where ready-to-book patients drift to the next clinic on the list.

MedspaDesk is the instant answer your site is missing: friendly replies at any hour, details captured, your team alerted, your team confirming.

Reply YES (seriously, one word) and I'll send your personalized demo. Here's a live example first: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `I have 3 install slots open this week`,
    text: `Hi ${clinic} team - quick heads-up: I personally set up every MedspaDesk demo - your services, your hours, your booking flow - and I only open a few installs at a time so each one is done properly.

Clinics quietly lose ready-to-book patients every night after the front desk closes. I'd rather ${clinic} be the one answering.

Want one of the slots? Reply YES and I'll claim it for ${clinic} and send your preview. Live demo here: ${link}${SIGNOFF}`
  })
];
function composeBase(lead) {
  const clinic = cleanClinic(lead.display_name || lead.clinic_name) || 'your clinic';
  const city = lead.city ? ` in ${lead.city}` : '';
  const idx = variantIndex(`${lead.lead_id}|${lead.email || ''}`, EMAIL_VARIANTS.length);
  const link = `${DEMO_LINK}?clinic=${encodeURIComponent(clinic)}${lead.city ? `&city=${encodeURIComponent(lead.city)}` : ''}`;
  const v = EMAIL_VARIANTS[idx]({ clinic, city, cityName: lead.city || '', link });
  return { ...v, variant: `V${idx + 1}` };
}
// Unique PS hook per recipient (12 base variants x 20 PS lines = 240 combos).
// Crisp, reply-triggering one-liners; no prices/money figures anywhere.
const PS_LINES = [
  'PS: Try opening your own site at 9pm tonight and asking a question. That silence is the whole problem.',
  'PS: I set these up personally, so I only onboard a few clinics at a time.',
  'PS: One-word reply is enough — YES — and I will send your personalized preview today.',
  'PS: Your competitors answer at 9pm. Most clinics still don\'t. That gap is the opportunity.',
  'PS: Imagine your last patient of the day booking herself at 10pm without anyone lifting a finger.',
  'PS: No app for your patients to download. It lives right on your website.',
  'PS: Your team stays in total control — every booking confirmed by a human, every time.',
  'PS: I built this after watching owners answer patient messages at midnight. Never again, if I can help it.',
  'PS: The demo link above is live - try asking it about Botox after hours like a real patient would.',
  'PS: If after-hours requests are not a priority, just ignore me. No hard feelings, no follow-up spam beyond this.',
  'PS: Front desks are busy until close. This covers everything after close, weekends included.',
  'PS: Setup is me configuring your services and hours — about ten minutes of your time, total.',
  'PS: Patients research treatments at night and decide by morning. Be the clinic that answered first.',
  'PS: It captures name, phone, treatment and preferred time — your team just confirms and books.',
  'PS: Small thing, big difference: replying in seconds instead of tomorrow morning.',
  'PS: You already pay to bring visitors to your site. This stops them leaking away after dark.',
  'PS: Worth one word? YES and your preview is on its way.',
  'PS: No contract games — if it does not catch real requests for you, we simply stop.',
  'PS: Your Instagram DMs at midnight could be your website\'s job instead.',
  'PS: Open the demo, ask it anything a patient would ask at night. That\'s the whole pitch, live.',
];
function compose(lead) {
  const base = composeBase(lead);
  const ps = PS_LINES[variantIndex(`${lead.lead_id}|${lead.email || ''}|ps`, PS_LINES.length)];
  const text = base.text.replace(SIGNOFF, `\n\n${ps}${SIGNOFF}`);
  return { subject: base.subject, text, variant: base.variant };
}

async function sendBrevo({ to, toName, subject, textContent, htmlContent, tags }) {
  const payload = JSON.stringify({
    sender: { name: process.env.BREVO_SENDER_NAME || 'Adnan | MedspaDesk', email: process.env.BREVO_SENDER_EMAIL },
    to: [{ email: to, name: toName || to }],
    replyTo: { name: process.env.BREVO_SENDER_NAME || 'Adnan | MedspaDesk', email: process.env.BREVO_REPLY_TO || process.env.BREVO_SENDER_EMAIL },
    subject, htmlContent, textContent, tags
  });
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: AbortSignal.timeout(20000),
        headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': process.env.BREVO_API_KEY },
        body: payload
      });
      const body = await res.text();
      let data; try { data = JSON.parse(body); } catch { data = { raw: body }; }
      if (res.ok) return data;
      // Do not retry a definite API rejection (bad address / auth); retry 429/5xx only
      if (res.status < 500 && res.status !== 429) throw new Error(`Brevo ${res.status}: ${body.slice(0, 300)}`);
      lastErr = new Error(`Brevo ${res.status}: ${body.slice(0, 200)}`);
    } catch (err) {
      lastErr = err;
      if (/Brevo 4\d\d/.test(String(err.message))) throw err;
    }
    if (attempt < 2) await sleep(5000 * (attempt + 1));
  }
  throw lastErr;
}
function appendLog(entry) {
  const log = readJson(LOG, []);
  log.push(entry);
  writeJson(LOG, log);
}
function appendResult(line) {
  fs.appendFileSync(RESULT_LOG, `[${new Date().toISOString()}] ${line}\n`);
}

async function main() {
  loadEnv();
  const dryRun = arg('dry-run') === 'true';
  const limit = Number(arg('limit', '300'));
  const intervalMin = Number(arg('interval', '3'));
  const intervalSec = Number(arg('interval-sec', '0'));
  const dailyCap = Number(arg('daily-cap', '100'));
  const startArg = arg('from');
  const start = startArg ? new Date(startArg) : new Date();
  const statesArg = arg('states');
  const states = statesArg && statesArg !== 'true' ? statesArg.split(',').map(s => s.trim().toUpperCase()).filter(Boolean) : null;
  const anyHours = arg('any-hours') === 'true';
  if (isNaN(start.getTime())) throw new Error('Invalid --from');

  const leads = readJson(VOLUME, []);
  const localLog = readJson(LOG, []);
  const stateLog = readJson(path.join(STATE, 'outreach-log.json'), []);
  const log = [...localLog, ...stateLog];
  const supp = [...readJson(SUPP, []), ...readJson(path.join(STATE, 'outreach-suppression.json'), [])];
  // A lead counts as sent only if it has a live 'sent' entry AND no 'void-nodelivery' entry for that lead/template.
  // Void entries are eligible for resend.
  const voidKeys = new Set(log.filter(l => l.status === 'void-nodelivery').map(l => `${l.lead_id}|${l.template}`));
  const sentEmails = new Set(log.filter(l => l.status === 'sent' && l.to && !voidKeys.has(`${l.lead_id}|${l.template}`)).map(l => norm(l.to)));
  const sentIds = new Set(log.filter(l => l.status === 'sent' && !voidKeys.has(`${l.lead_id}|${l.template}`)).map(l => l.lead_id));
  const suppSet = new Set(supp.map(s => norm(s.email)));
  const queue = new Set(readJson(path.join(STATE, 'master-queue.json'), []).map(l => norm(l.email)));

  const eligible = [];
  const seen = new Set();
  for (const l of leads) {
    const e = norm(l.email);
    if (!e || !e.includes('@') || seen.has(e) || suppSet.has(e) || sentEmails.has(e) || queue.has(e) || sentIds.has(l.lead_id)
      || isDirectory(l.evidence_url || l.website_url)) continue;
    seen.add(e);
    eligible.push(l);
  }
  // Shared Brevo quota (300/day, IST calendar day) + Brevo live credits + own 200/day cap.
  const todayIst = istDateOf();
  const clinicSentToday = countSentOnIstDay(localLog, todayIst);
  const jobsLog = readJson(path.join(ROOT, 'career', 'applications-log.json'), []);
  const jobsSentToday = countSentOnIstDay(jobsLog, todayIst);
  const quota = await getBrevoQuota(process.env.BREVO_API_KEY);
  const credits = quota ? quota.credits : null;
  const remainingToday = remainingAllowed({ ownSentToday: clinicSentToday, otherSentToday: jobsSentToday, dailyCap, credits });

  const filtered = states ? eligible.filter(l => states.includes(String(l.state || '').toUpperCase())) : eligible;
  const batch = filtered.slice(0, limit);
  const planned = batch.slice(0, remainingToday);
  const et = etParts();

  console.log(JSON.stringify({
    dryRun, volumePool: leads.length, eligible: eligible.length, states, anyHours, planned: planned.length,
    intervalMin, intervalSec, dailyCap, sharedCap: SHARED_DAILY_CAP, todayIst,
    clinicSentToday, jobsSentToday, brevoCredits: credits, remainingToday, et
  }, null, 2));
  if (dryRun) {
    for (const l of planned.slice(0, 10)) { const c = compose(l); console.log(`[dry-run] ${l.lead_id} <${l.email}> | ${c.variant} | ${c.subject}`); }
    return;
  }
  if (!planned.length) { appendResult(`DONE sent=0 failed=0 (remainingToday=${remainingToday}, credits=${credits})`); console.log('Nothing to send: quota/shared budget exhausted for today (IST).'); return; }
  let sent = 0, failed = 0, consecutiveApiFails = 0, nextAt = start;
  for (let i = 0; i < planned.length; i++) {
    const lead = planned[i];
    // Business-hours + daily-cap guardrails (protects deliverability and open rates)
    for (;;) {
      const waitMs = nextAt.getTime() - Date.now();
      if (waitMs > 0) {
        console.log(`Waiting ${Math.round(waitMs / 1000)}s for ${lead.lead_id} <${lead.email}> at ${nextAt.toISOString()}`);
        await sleep(waitMs);
      }
      const t = etParts();
      if (!anyHours && (['Sat', 'Sun'].includes(t.weekday) || t.hour < 8 || t.hour >= 17)) {
        const win = nextBusinessWindow();
        console.log(`Outside ET business hours (${t.weekday} ${t.hour}:00); resuming at ${win.toISOString()}`);
        nextAt = win;
        continue;
      }
      break;
    }
    // Re-check suppression and dedupe right before send
    const liveLog = readJson(LOG, []);
    const liveSupp = readJson(SUPP, []);
    const e = norm(lead.email);
    if (liveSupp.some(s => norm(s.email) === e) || liveLog.some(l => l.status === 'sent' && norm(l.to) === e)) {
      console.log(`SKIP (suppressed/already sent) ${lead.lead_id} <${e}>`);
      continue;
    }
    const { subject, text, variant } = compose(lead);
    const display = cleanClinic(lead.display_name || lead.clinic_name);
    const entry = {
      at: new Date().toISOString(), scheduled_for: new Date().toISOString(),
      lead_id: lead.lead_id, clinic_name: display,
      city: lead.city || '', state: lead.state || '', to: e,
      template: 'volume300', subject, variant, status: 'sent', source: 'volume-send',
      evidence_url: lead.evidence_url || lead.verified_source || ''
    };
    try {
      const data = await sendBrevo({ to: e, toName: display, subject,
        textContent: text, htmlContent: toHtml(text),
        tags: ['medspadesk', 'volume300', variant.toLowerCase(), lead.lead_id.toLowerCase()] });
      entry.messageId = data.messageId || null;
      appendLog(entry);
      appendResult(`SENT ${lead.lead_id} ${e} messageId=${entry.messageId || ''}`);
      console.log(`SENT ${++sent}/${planned.length} ${lead.lead_id} ${e}`);
    } catch (err) {
      entry.status = 'failed';
      entry.error = String(err.message || err).slice(0, 400);
      appendLog(entry);
      appendResult(`FAILED ${lead.lead_id} ${e}: ${entry.error}`);
      console.error(`FAILED ${lead.lead_id} ${e}: ${entry.error}`);
      failed++;
      // Stop only on repeated definite API rejections to avoid burning the sender reputation
      if (/Brevo 4\d\d/.test(entry.error)) consecutiveApiFails++;
      else consecutiveApiFails = 0;
      if (consecutiveApiFails >= 3) { appendResult('STOP after 3 API rejections'); break; }
    }
    nextAt = new Date(Date.now() + (intervalSec > 0 ? intervalSec * 1000 : intervalMin * 60000));
  }
  appendResult(`DONE sent=${sent} failed=${failed}`);
  console.log(JSON.stringify({ sent, failed }, null, 2));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
