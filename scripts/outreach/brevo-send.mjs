#!/usr/bin/env node
/**
 * Brevo outreach sender (quality-first, no mass blasts).
 *
 * Usage:
 *   node scripts/outreach/brevo-send.mjs --template test
 *   node scripts/outreach/brevo-send.mjs --template day1 --limit 7 --from 2026-12-28T14:00:00Z --interval 12
 *   node scripts/outreach/brevo-send.mjs --report
 *
 * Required env (loaded from .env.local): BREVO_API_KEY, BREVO_SENDER_EMAIL, BREVO_SENDER_NAME
 * Optional: BREVO_REPLY_TO (defaults to sender)
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const LOG = path.join(ROOT, 'data', 'outreach-log.json');
const SUPPRESS = path.join(ROOT, 'data', 'outreach-suppression.json');

function dataPath() {
  const p = arg('data', 'scripts/outreach/miami-queue.json');
  return path.isAbsolute(p) ? p : path.join(ROOT, p);
}

function loadEnv() {
  const envPath = path.join(ROOT, '.env.local');
  if (!fs.existsSync(envPath)) throw new Error('.env.local not found');
  const text = fs.readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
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

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}
function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2));
}

function nowIso() { return new Date().toISOString(); }

function isSuppressed(email, suppression) {
  const e = (email || '').toLowerCase().trim();
  return suppression.some(s => (s.email || '').toLowerCase().trim() === e);
}

function alreadySent(log, leadId, template) {
  return log.some(e => e.lead_id === leadId && e.template === template && e.status === 'sent');
}

function appendLog(entry) {
  const log = readJson(LOG, []);
  log.push(entry);
  writeJson(LOG, log);
}

function render(template, vars) {
  return template.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] ?? ''));
}

async function sendBrevo({ to, toName, subject, htmlContent, textContent, tags = [] }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const senderName = process.env.BREVO_SENDER_NAME || 'MedspaDesk';
  const replyTo = process.env.BREVO_REPLY_TO || senderEmail;
  if (!apiKey) throw new Error('BREVO_API_KEY missing');
  if (!senderEmail) throw new Error('BREVO_SENDER_EMAIL missing');
  const res = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'accept': 'application/json', 'content-type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({
      sender: { name: senderName, email: senderEmail },
      to: [{ email: to, name: toName || to }],
      replyTo: { name: senderName, email: replyTo },
      subject,
      htmlContent,
      textContent,
      tags,
    }),
  });
  const text = await res.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`Brevo ${res.status}: ${text.slice(0, 500)}`);
    err.data = data;
    throw err;
  }
  return data;
}

function textToHtml(text) {
  const esc = s => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#111">${esc(text).split(/\n{2,}/).map(p=>`<p>${p.replace(/\n/g,'<br>')}</p>`).join('')}</div>`;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  loadEnv();
  const template = arg('template', 'report');
  const queue = readJson(dataPath(), []);
  const suppression = readJson(SUPPRESS, []);

  if (template === 'report') {
    const log = readJson(LOG, []);
    const sent = log.filter(l => l.status === 'sent');
    const failed = log.filter(l => l.status === 'failed');
    const byTemplate = {};
    for (const l of sent) byTemplate[l.template] = (byTemplate[l.template] || 0) + 1;
    console.log(JSON.stringify({ total: log.length, sent: sent.length, failed: failed.length, byTemplate, last10: log.slice(-10) }, null, 2));
    return;
  }

  if (template === 'suppress') {
    const email = arg('email');
    const reason = arg('reason', 'manual');
    if (!email) throw new Error('--email required');
    suppression.push({ email, reason, at: nowIso() });
    writeJson(SUPPRESS, suppression);
    console.log(`Suppressed ${email}`);
    return;
  }

  if (template === 'test') {
    const to = arg('to', process.env.BREVO_SENDER_EMAIL);
    const subject = 'MedspaDesk sender test';
    const text = `This is a MedspaDesk test send.\n\nFrom: ${process.env.BREVO_SENDER_NAME} <${process.env.BREVO_SENDER_EMAIL}>\nReply-to: ${process.env.BREVO_REPLY_TO || process.env.BREVO_SENDER_EMAIL}\nTime: ${nowIso()}\n\nIf you received this, the Brevo sender path is working.`;
    const data = await sendBrevo({ to, toName: 'Adnan', subject, htmlContent: textToHtml(text), textContent: text, tags: ['medspadesk', 'test'] });
    appendLog({ at: nowIso(), lead_id: 'TEST', to, template: 'test', subject, status: 'sent', messageId: data.messageId || null });
    console.log(JSON.stringify({ ok: true, to, messageId: data.messageId || null }, null, 2));
    return;
  }

  // Day 1 sends
  const limit = Number(arg('limit', '7'));
  const intervalMin = Number(arg('interval', '12'));
  const fromArg = arg('from');
  const dryRun = arg('dry-run') === 'true';
  const only = (arg('only', '') || '').split(',').map(s=>s.trim()).filter(Boolean);
  const start = fromArg ? new Date(fromArg) : new Date();
  if (isNaN(start.getTime())) throw new Error('Invalid --from date');

  const log = readJson(LOG, []);
  const eligible = queue.filter(l => {
    if (only.length && !only.includes(l.lead_id)) return false;
    if (!l.email) return false;
    if (isSuppressed(l.email, suppression)) return false;
    if (alreadySent(log, l.lead_id, template)) return false;
    if (l.status === 'do_not_contact') return false;
    return true;
  }).slice(0, limit);

  if (eligible.length === 0) {
    console.log('No eligible leads.');
    return;
  }

  console.log(`Planning ${eligible.length} sends (${template})${dryRun ? ' [DRY RUN]' : ''}`);
  for (let i = 0; i < eligible.length; i++) {
    const lead = eligible[i];
    const sendAt = new Date(start.getTime() + i * intervalMin * 60 * 1000);
    const waitMs = sendAt.getTime() - Date.now();
    const vars = { ...lead, sender_name: process.env.BREVO_SENDER_NAME || 'Adnan | MedspaDesk', demo_url: 'https://medspa-desk.vercel.app/' };
    const subject = render(lead.subject, vars);
    const text = render(lead.email_body, vars);

    if (dryRun) {
      console.log(`[dry-run] ${sendAt.toISOString()} ${lead.lead_id} <${lead.email}> | ${subject}`);
      continue;
    }

    if (waitMs > 0) {
      console.log(`Waiting ${Math.round(waitMs/1000)}s for ${lead.lead_id} <${lead.email}> at ${sendAt.toISOString()}`);
      await sleep(waitMs);
    }

    try {
      const data = await sendBrevo({
        to: lead.email,
        toName: lead.owner_or_manager_name || lead.clinic_name,
        subject,
        htmlContent: textToHtml(text),
        textContent: text,
        tags: ['medspadesk', path.basename(dataPath(), '.json').replace(/-queue|-batch/g, ''), template, lead.lead_id.toLowerCase()],
      });
      const entry = { at: nowIso(), scheduled_for: sendAt.toISOString(), lead_id: lead.lead_id, clinic_name: lead.clinic_name, to: lead.email, template, subject, status: 'sent', messageId: data.messageId || null };
      appendLog(entry);
      console.log(`SENT ${lead.lead_id} ${lead.email} messageId=${data.messageId || ''}`);
    } catch (err) {
      const entry = { at: nowIso(), scheduled_for: sendAt.toISOString(), lead_id: lead.lead_id, clinic_name: lead.clinic_name, to: lead.email, template, subject, status: 'failed', error: String(err.message || err).slice(0, 500) };
      appendLog(entry);
      console.error(`FAILED ${lead.lead_id} ${lead.email}: ${err.message}`);
    }
  }
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
