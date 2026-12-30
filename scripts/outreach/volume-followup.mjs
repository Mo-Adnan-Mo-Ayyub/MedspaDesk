#!/usr/bin/env node
/**
 * Day-3 follow-up for volume300 sends (non-repliers).
 *
 * Most cold-email replies arrive on touch 2-3, not touch 1. This sends a short,
 * different bump (rotating angles, no prices/money figures) to clinics that
 * received a volume300 email at least --days ago, were not suppressed/bounced,
 * and have not already received this follow-up. Personalized demo link included.
 *
 * Usage:
 *   node scripts/outreach/volume-followup.mjs --dry-run --days 0
 *   node scripts/outreach/volume-followup.mjs --days 3 --limit 500 --interval-sec 15 --daily-cap 1500
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const LOG = path.join(ROOT, 'data', 'outreach-log.json');
const SUPP = path.join(ROOT, 'data', 'outreach-suppression.json');
const STATE = path.join(ROOT, 'scripts', 'outreach', 'state');
const VOLUME = path.join(ROOT, 'scripts', 'outreach', 'volume-verified.json');
const RESULT_LOG = path.join(ROOT, 'data', 'volume-followup.log');
const TEMPLATE = 'volume300-followup3';
const DEMO_BASE = 'https://medspa-desk.vercel.app/';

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
function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return f; } }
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
  return { date: `${o.year}-${o.month}-${o.day}`, hour: Number(o.hour), weekday: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(d) };
}
function nextBusinessWindow(from = new Date(Date.now() + 60000)) {
  const d = new Date(from);
  for (let i = 0; i < 200; i++) {
    const t = etParts(d);
    if (!['Sat', 'Sun'].includes(t.weekday) && t.hour >= 8 && t.hour < 17) return d;
    d.setMinutes(d.getMinutes() + 15);
  }
  return new Date(Date.now() + 3600000);
}
function cleanClinic(s) {
  return String(s || '').replace(/&#\d+;|&#x[0-9a-f]+;|&[a-z]+;/gi, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}
function variantIndex(seedStr, n) {
  let h = 0;
  for (let i = 0; i < seedStr.length; i++) h = (h * 31 + seedStr.charCodeAt(i)) >>> 0;
  return h % n;
}
const SIGNOFF = `\n\nAdnan | MedspaDesk\nReply "stop" and I won't email again.`;
const FOLLOWUPS = [
  ({ clinic, link, origSubject }) => ({
    subject: `Re: ${origSubject}`.slice(0, 90),
    text: `Hi ${clinic} team - floating my last note back up.

Quick recap: MedspaDesk answers website questions at any hour, captures name/phone/treatment/preferred time, and alerts your team. You confirm every slot yourselves.

Want me to set up a ${clinic} version to try? Reply YES - one word is enough - and I'll send your preview. Here's one for your clinic: ${link}${SIGNOFF}`
  }),
  ({ clinic, link }) => ({
    subject: `Reply YES - I'll build it for ${clinic}`,
    text: `Hi ${clinic} team - quick bump on my note from earlier this week about after-hours website questions.

If a visitor asks about a treatment tonight, an instant answer usually beats tomorrow morning's reply. MedspaDesk handles that first reply and hands your team the details to confirm.

Happy to show you what it looks like for ${clinic}: ${link}${SIGNOFF}`
  }),
  ({ clinic, city, link }) => ({
    subject: `After 6pm, ${clinic} is closed on the internet`,
    text: `Hi ${clinic} team - one last thought on ${clinic}'s after-hours inquiries${city}: the clinics that win evening shoppers are usually just the first to answer well.

MedspaDesk gives ${clinic} that instant first reply on your own website, then your team takes over. Nothing is confirmed without you.

If you're open to it, here's a personalized preview: ${link}${SIGNOFF}`
  })
];
function compose(entry, lead) {
  const clinic = cleanClinic(entry.clinic_name || lead.display_name || lead.clinic_name) || 'your clinic';
  const cityName = entry.city || lead.city || '';
  const city = cityName ? ` in ${cityName}` : '';
  const link = `${DEMO_BASE}?clinic=${encodeURIComponent(clinic)}${cityName ? `&city=${encodeURIComponent(cityName)}` : ''}`;
  const idx = variantIndex(`${entry.lead_id}|${entry.to || ''}|followup3`, FOLLOWUPS.length);
  const origSubject = (entry.subject || 'after-hours website questions').replace(/^Re:\s*/i, '');
  const v = FOLLOWUPS[idx]({ clinic, city, cityName, link, origSubject });
  return { ...v, variant: `F${idx + 1}` };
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
function countSentToday(log) {
  const today = new Date().toISOString().slice(0, 10);
  return log.filter(l => l.status === 'sent' && (l.at || '').slice(0, 10) === today).length;
}

async function main() {
  loadEnv();
  const dryRun = arg('dry-run') === 'true';
  const days = Number(arg('days', '3'));
  const limit = Number(arg('limit', '500'));
  const intervalSec = Number(arg('interval-sec', '15'));
  const dailyCap = Number(arg('daily-cap', '1500'));

  const log = [...readJson(LOG, []), ...readJson(path.join(STATE, 'outreach-log.json'), [])];
  const supp = [...readJson(SUPP, []), ...readJson(path.join(STATE, 'outreach-suppression.json'), [])];
  const suppSet = new Set(supp.map(s => norm(s.email)));
  const leads = readJson(VOLUME, []);
  const leadByEmail = new Map(leads.map(l => [norm(l.email), l]));
  const alreadyFollowed = new Set(log.filter(l => l.template === TEMPLATE && l.status === 'sent').map(l => norm(l.to)));
  const cutoff = Date.now() - days * 86400000;

  const seen = new Set();
  const eligible = [];
  for (const e of log) {
    if (e.template !== 'volume300' || e.status !== 'sent' || !e.to || !e.at) continue;
    const em = norm(e.to);
    if (seen.has(em) || suppSet.has(em) || alreadyFollowed.has(em)) continue;
    if (new Date(e.at).getTime() > cutoff) continue;
    seen.add(em);
    eligible.push(e);
  }
  const batch = eligible.slice(0, limit);
  const et = etParts();
  console.log(JSON.stringify({ dryRun, days, eligible: eligible.length, planned: batch.length, intervalSec, dailyCap, et }, null, 2));
  if (dryRun) {
    for (const e of batch.slice(0, 10)) {
      const c = compose(e, leadByEmail.get(norm(e.to)) || {});
      console.log(`[dry-run] ${e.lead_id} <${e.to}> | ${c.variant} | ${c.subject}`);
    }
    return;
  }

  let sent = 0, failed = 0, consecutiveApiFails = 0, nextAt = new Date();
  for (const entry0 of batch) {
    for (;;) {
      const waitMs = nextAt.getTime() - Date.now();
      if (waitMs > 0) {
        console.log(`Waiting ${Math.round(waitMs / 1000)}s for ${entry0.lead_id} <${entry0.to}> at ${nextAt.toISOString()}`);
        await sleep(waitMs);
      }
      const t = etParts();
      if (['Sat', 'Sun'].includes(t.weekday) || t.hour < 8 || t.hour >= 17) {
        const win = nextBusinessWindow();
        console.log(`Outside ET business hours (${t.weekday} ${t.hour}:00); resuming at ${win.toISOString()}`);
        nextAt = win;
        continue;
      }
      if (countSentToday(readJson(LOG, [])) >= dailyCap) {
        const tomorrow = new Date(Date.now() + 86400000);
        const win = nextBusinessWindow(tomorrow);
        console.log(`Daily cap ${dailyCap} reached; resuming at ${win.toISOString()}`);
        nextAt = win;
        continue;
      }
      break;
    }
    const e = norm(entry0.to);
    const liveLog = readJson(LOG, []);
    const liveSupp = readJson(SUPP, []);
    if (liveSupp.some(s => norm(s.email) === e)
      || liveLog.some(l => l.template === TEMPLATE && l.status === 'sent' && norm(l.to) === e)) {
      console.log(`SKIP (suppressed/already followed) ${entry0.lead_id} <${e}>`);
      continue;
    }
    const lead = leadByEmail.get(e) || {};
    const { subject, text, variant } = compose(entry0, lead);
    const display = cleanClinic(entry0.clinic_name || lead.display_name || lead.clinic_name);
    const entry = {
      at: new Date().toISOString(), scheduled_for: new Date().toISOString(),
      lead_id: entry0.lead_id, clinic_name: display,
      city: entry0.city || lead.city || '', state: entry0.state || lead.state || '',
      to: e, template: TEMPLATE, subject, variant, status: 'sent', source: 'volume-followup',
      evidence_url: entry0.evidence_url || ''
    };
    try {
      const data = await sendBrevo({ to: e, toName: display, subject,
        textContent: text, htmlContent: toHtml(text),
        tags: ['medspadesk', 'volume300-followup3', variant.toLowerCase(), entry0.lead_id.toLowerCase()] });
      entry.messageId = data.messageId || null;
      appendLog(entry);
      appendResult(`SENT ${entry0.lead_id} ${e} ${variant} messageId=${entry.messageId || ''}`);
      console.log(`SENT ${++sent}/${batch.length} ${entry0.lead_id} ${e} ${variant}`);
    } catch (err) {
      entry.status = 'failed';
      entry.error = String(err.message || err).slice(0, 400);
      appendLog(entry);
      appendResult(`FAILED ${entry0.lead_id} ${e}: ${entry.error}`);
      console.error(`FAILED ${entry0.lead_id} ${e}: ${entry.error}`);
      failed++;
      if (/Brevo 4\d\d/.test(entry.error)) consecutiveApiFails++;
      else consecutiveApiFails = 0;
      if (consecutiveApiFails >= 3) { appendResult('STOP after 3 API rejections'); break; }
    }
    nextAt = new Date(Date.now() + intervalSec * 1000);
  }
  appendResult(`DONE sent=${sent} failed=${failed}`);
  console.log(JSON.stringify({ sent, failed }, null, 2));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
