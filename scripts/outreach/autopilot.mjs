#!/usr/bin/env node
/**
 * MedspaDesk cloud autopilot (runs in GitHub Actions even when local PC is off).
 *
 * Every 15 minutes:
 *   1. Polls Gmail for replies/opt-outs/bounces (when Gmail OAuth secrets are set)
 *   2. Auto-suppresses opt-outs and bounces; logs interested replies for the owner
 *   3. Researches new verified-only leads once per day
 *   4. Sends due Day 1 / Day 3 / Day 5 / Day 8 emails, staggered, capped, logged
 *   5. Commits state back to the repo so state survives across runs
 *
 * Safety: verified emails only, no placeholders, no form submits, no blasts,
 * business-hours + daily caps + 10-minute spacing, honors opt-outs/replies.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { runResearch } from './autopilot-research.mjs';

const ROOT = process.cwd();
const STATE = path.join(ROOT, 'scripts', 'outreach', 'state');
const LOCAL_LOG = path.join(ROOT, 'data', 'outreach-log.json');
const DEMO_URL = 'https://medspa-desk.vercel.app/';
const DAY1_CAP = 12;
const FOLLOWUP_CAP = 8;
const RUN_CAP = 2;
const MIN_SPACING_MIN = 10;

const DRY_RUN = process.argv.includes('--dry-run');
const SKIP_COMMIT = process.argv.includes('--no-commit');

function loadEnv() {
  const p = path.join(ROOT, '.env.local');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
function readJson(p, fallback) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } }
function writeJson(p, v) { fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); }
function nowIso() { return new Date().toISOString(); }
function validEmail(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test((e || '').trim()); }
function norm(e) { return (e || '').toLowerCase().trim(); }
function render(t, vars) { return (t || '').replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? ''); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function etNow() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
  }).formatToParts(new Date());
  const o = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return { date: `${o.year}-${o.month}-${o.day}`, hour: Number(o.hour), minute: Number(o.minute),
    weekday: new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short' }).format(new Date()) };
}

// Hard guard: first-touch/follow-up copy must never include prices or money figures.
const MONEY_MENTION = /[$€£₹]|\b(?:usd|eur|gbp|inr|dollars?|prices?|pricing|costs?|fees?|per\s+month|monthly|\/mo)\b|\bfrom\s+\d+\s*(?:\/\s*\w+)?/i;
const OPT_OUT = /\b(stop|opt[\s-]?out|unsubscribe|no\s+thanks|not\s+interested|remove\s+me|do\s+not\s+contact|don'?t\s+contact|please\s+don'?t|take\s+me\s+off)\b/i;
const BOUNCE = /\b(mail\s+delivery\s+failed|undeliverable|delivery\s+status|user\s+unknown|does\s+not\s+exist|550\s|bounce|address\s+not\s+found|recipient\s+not\s+found)\b/i;
const INTEREST = /\b(yes|sure|interested|demo|preview|worth\s+a\s+look|let'?s|schedule|call|send\s+it|how\s+much|tell\s+me\s+more|book)\b/i;

async function gmailAccessToken() {
  const { GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET, GMAIL_REFRESH_TOKEN } = process.env;
  if (!GMAIL_CLIENT_ID || !GMAIL_CLIENT_SECRET || !GMAIL_REFRESH_TOKEN) return null;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal: AbortSignal.timeout(10000),
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: GMAIL_CLIENT_ID, client_secret: GMAIL_CLIENT_SECRET,
      refresh_token: GMAIL_REFRESH_TOKEN, grant_type: 'refresh_token' })
  });
  if (!res.ok) throw new Error(`Gmail token refresh failed: ${res.status}`);
  return (await res.json()).access_token;
}

async function pollGmail(log, suppression, replies, checkState) {
  const token = await gmailAccessToken();
  if (!token) return { enabled: false, newMessages: 0, suppressed: 0, replies: 0 };
  const headers = { authorization: `Bearer ${token}` };
  const list = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages?q=newer_than:2d&maxResults=50',
    { headers, signal: AbortSignal.timeout(10000) });
  if (!list.ok) throw new Error(`Gmail list failed: ${list.status}`);
  const { messages = [] } = await list.json();
  const seen = new Set(checkState.message_ids || []);
  const fresh = messages.filter(m => !seen.has(m.id)).slice(0, 50);
  const sentEmails = new Set(log.filter(l => l.status === 'sent' && l.to).map(l => norm(l.to)));
  const suppSet = new Set(suppression.map(s => norm(s.email)));
  const replyIds = new Set(replies.map(r => r.message_id));
  let suppressed = 0, newReplies = 0;

  for (const m of fresh) {
    seen.add(m.id);
    try {
      const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
        { headers, signal: AbortSignal.timeout(8000) });
      if (!r.ok) continue;
      const d = await r.json();
      const h = Object.fromEntries((d.payload?.headers || []).map(x => [x.name.toLowerCase(), x.value]));
      const fromMatch = (h.from || '').match(/<([^>]+)>/) || (h.from || '').match(/([^\s@<>]+@[^\s@<>]+)/);
      const from = fromMatch ? norm(fromMatch[1] || fromMatch[2]) : '';
      const text = `${h.subject || ''} ${d.snippet || ''}`;
      if (!from || !sentEmails.has(from)) continue;
      if (OPT_OUT.test(text) || BOUNCE.test(text)) {
        if (!suppSet.has(from)) {
          suppression.push({ email: from, reason: BOUNCE.test(text) ? 'auto bounce detected in Gmail' : 'auto opt-out reply in Gmail', at: nowIso() });
          suppSet.add(from); suppressed++;
        }
      } else if (!replyIds.has(m.id)) {
        replies.push({ message_id: m.id, from, subject: h.subject || '', snippet: d.snippet || '',
          at: h.date || nowIso(), logged_at: nowIso(),
          category: INTEREST.test(text) ? 'interested' : 'other', followup_needed: false });
        replyIds.add(m.id); newReplies++;
      }
    } catch {}
  }
  checkState.checked_at = nowIso();
  checkState.message_ids = [...seen].slice(-500);
  return { enabled: true, newMessages: fresh.length, suppressed, replies: newReplies };
}

function firstName(raw) {
  if (!raw || /team|unknown/i.test(raw)) return 'team';
  return raw.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s*/i, '').trim().split(/[\s/,(]/)[0] || 'team';
}
function followupText(template, lead) {
  const name = firstName(lead.owner_or_manager_name);
  const greet = name === 'team' ? `Hi ${lead.clinic_name} team` : `Hi ${name}`;
  if (template === 'followup3') return `${greet} — following up on my note about after-hours questions at ${lead.clinic_name}.

Most visitors who browse after 6 PM won't leave a voicemail or fill out a long form. The helper I built answers FAQs, captures name/phone/service/time and alerts your front desk — you confirm every slot.

Want me to set up a ${lead.clinic_name} version this week? No obligation - you only keep it if it catches real requests.

Adnan | MedspaDesk
Reply "stop" and I won't email again.`;
  if (template === 'followup5') return `${greet} — one quick thought on ${lead.clinic_name}'s after-hours leads.

Even a handful of caught evening consults a month usually pays for itself. I can configure your services and hours in about 10 minutes; nothing goes live without your okay.

Want me to set it up?

Adnan | MedspaDesk
Reply "stop" and I won't email again.`;
  return `${greet} — last note from me. If after-hours booking requests aren't a priority right now, no problem at all.

If that changes later, reply here and I'll set up a ${lead.clinic_name} version (your team still confirms every slot).

Adnan | MedspaDesk
Reply "stop" and I won't email again.`;
}

async function sendBrevo({ to, toName, subject, htmlContent, textContent, tags }) {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const senderName = process.env.BREVO_SENDER_NAME || 'Adnan | MedspaDesk';
  const replyTo = process.env.BREVO_REPLY_TO || senderEmail;
  if (!apiKey || !senderEmail) throw new Error('BREVO_API_KEY / BREVO_SENDER_EMAIL missing');
  const esc = s => (s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const html = htmlContent || `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#111">${esc(textContent).split(/\n{2,}/).map(p=>`<p>${p.replace(/\n/g,'<br>')}</p>`).join('')}</div>`;
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: AbortSignal.timeout(15000),
        headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': apiKey },
        body: JSON.stringify({ sender: { name: senderName, email: senderEmail },
          to: [{ email: to, name: toName || to }], replyTo: { name: senderName, email: replyTo },
          subject, htmlContent: html, textContent, tags })
      });
      const text = await res.text();
      let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
      if (!res.ok) throw new Error(`Brevo ${res.status}: ${text.slice(0, 300)}`);
      return data;
    } catch (e) { lastErr = e; if (attempt === 0) await sleep(2500); }
  }
  throw lastErr;
}

function appendLog(entry) {
  const stateLog = readJson(path.join(STATE, 'outreach-log.json'), []);
  stateLog.push(entry);
  writeJson(path.join(STATE, 'outreach-log.json'), stateLog);
  if (fs.existsSync(LOCAL_LOG)) {
    const local = readJson(LOCAL_LOG, []);
    if (!local.some(e => e.lead_id === entry.lead_id && e.template === entry.template && e.at === entry.at)) {
      local.push(entry);
      writeJson(LOCAL_LOG, local);
    }
  }
}

function gitCommitState(message) {
  if (DRY_RUN || SKIP_COMMIT) return false;
  const cfg = [
    ['config','user.name','medspadesk-autopilot'],
    ['config','user.email','autopilot@users.noreply.github.com'],
    ['add','scripts/outreach/state'],
  ];
  for (const a of cfg) {
    const r = spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) { console.error('git ' + a.join(' ') + ' failed: ' + r.stderr); return false; }
  }
  const diff = spawnSync('git', ['diff','--cached','--quiet'], { cwd: ROOT });
  if (diff.status === 0) return false;
  const commit = spawnSync('git', ['commit','-m',message], { cwd: ROOT, encoding: 'utf8' });
  if (commit.status !== 0) { console.error('git commit failed: ' + commit.stderr); return false; }
  for (const args of [['pull','--rebase','origin','HEAD'], ['push','origin','HEAD']]) {
    const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
    if (r.status !== 0) { console.error('git ' + args.join(' ') + ' failed: ' + r.stderr); return false; }
  }
  return true;
}

async function main() {
  loadEnv();
  if (!DRY_RUN && (!process.env.BREVO_API_KEY || !process.env.BREVO_SENDER_EMAIL)) {
    console.error('Autopilot fatal: BREVO_API_KEY and BREVO_SENDER_EMAIL must be set (add them as GitHub Actions secrets or in .env.local).');
    process.exit(1);
  }
  const t = etNow();
  const stateLog = readJson(path.join(STATE, 'outreach-log.json'), []);
  const suppression = readJson(path.join(STATE, 'outreach-suppression.json'), []);
  const master = readJson(path.join(STATE, 'master-queue.json'), []);
  const replies = readJson(path.join(STATE, 'outreach-replies.json'), []);
  const checkState = readJson(path.join(STATE, 'last-gmail-check.json'), { message_ids: [] });
  const daily = readJson(path.join(STATE, 'daily-counts.json'), {});
  const lastResearch = readJson(path.join(STATE, 'last-research.json'), { last_date: '' });
  const counts = daily[t.date] || { day1: 0, followup: 0 };

  const result = { at: nowIso(), et: t, dryRun: DRY_RUN };
  try {
    result.gmail = await pollGmail(stateLog, suppression, replies, checkState);
  } catch (e) {
    result.gmailError = String(e.message || e);
    console.error('Gmail poll error:', result.gmailError);
  }

  // Daily verified-only research (once per ET day, 9am ET onward)
  if (lastResearch.last_date !== t.date && t.hour >= 9) {
    try {
      result.research = await runResearch({ dryRun: DRY_RUN });
      if (!DRY_RUN) { lastResearch.last_date = t.date; writeJson(path.join(STATE, 'last-research.json'), lastResearch); }
    } catch (e) { result.researchError = String(e.message || e); }
  }

  const suppSet = new Set(suppression.map(s => norm(s.email)));
  const replied = new Set(replies.map(r => norm(r.from)));
  // Sent IDs never re-send. Recent "queued" IDs are reserved for the local batch;
  // queued entries older than 30 min are picked up by the cloud (PC-down recovery).
  const sentDay1 = new Set(stateLog.filter(l => l.template === 'day1' && l.status === 'sent').map(l => l.lead_id));
  const queuedRecent = new Map();
  for (const l of stateLog) {
    if (l.template === 'day1' && l.status === 'queued') {
      queuedRecent.set(l.lead_id, new Date(l.at).getTime());
    }
  }
  const isRecentQueue = id => (Date.now() - (queuedRecent.get(id) || 0)) < 30 * 60000;
  const sentByTemplate = new Set(stateLog.filter(l => l.status === 'sent').map(l => `${l.lead_id}|${l.template}`));
  const sentEmails = new Set(stateLog.filter(l => l.status === 'sent' && l.to).map(l => norm(l.to)));

  const lastSend = stateLog.filter(l => l.status === 'sent').slice(-1)[0];
  const minsSinceLast = lastSend ? (Date.now() - new Date(lastSend.at).getTime()) / 60000 : 999;
  const openHours = !['Sat','Sun'].includes(t.weekday) && t.hour >= 8 && t.hour < 17;

  const planned = [];
  if (openHours && minsSinceLast >= MIN_SPACING_MIN && (counts.day1 + counts.followup) < (DAY1_CAP + FOLLOWUP_CAP)) {
    // Day 8/5/3 follow-ups first (highest intent signal: already received day1 & didn't reply)
    const followCandidates = [];
    for (const l of stateLog.filter(x => x.template === 'day1' && x.status === 'sent')) {
      const email = norm(l.to);
      if (!email || suppSet.has(email) || replied.has(email)) continue;
      const days = (Date.now() - new Date(l.at).getTime()) / 86400000;
      const stage = days >= 8 ? 8 : days >= 5 ? 5 : days >= 3 ? 3 : 0;
      if (!stage) continue;
      const tpl = `followup${stage}`;
      if (sentByTemplate.has(`${l.lead_id}|${tpl}`)) continue;
      // If a later follow-up exists, don't send an earlier one
      if (['followup5','followup8'].some(x => sentByTemplate.has(`${l.lead_id}|${x}`))) continue;
      followCandidates.push({ lead_id: l.lead_id, clinic_name: l.clinic_name || l.to,
        owner_or_manager_name: '', email, template: tpl,
        subject: `Re: ${l.subject || 'after-hours consult requests'}`,
        email_body: followupText(tpl, { clinic_name: l.clinic_name || 'your clinic', owner_or_manager_name: '' }),
        stage });
    }
    followCandidates.sort((a,b) => (8-a.stage) - (8-b.stage));
    for (const f of followCandidates) {
      if (planned.length >= RUN_CAP || counts.followup >= FOLLOWUP_CAP) break;
      planned.push({ ...f, kind: 'followup' });
    }
    // Day 1 verified leads
    const day1 = master.filter(l => validEmail(l.email) && !suppSet.has(norm(l.email))
      && !sentEmails.has(norm(l.email)) && !sentDay1.has(l.lead_id) && !replied.has(norm(l.email))
      && !isRecentQueue(l.lead_id) && l.status !== 'do_not_contact');
    const ownerRank = l => {
      const n = (l.owner_or_manager_name || '').trim();
      if (n && !/team|unknown|\/|,|injector/i.test(n) && n.split(/\s+/).length <= 3) return 0;
      return n && !/team|unknown/i.test(n) ? 1 : 2;
    };
    day1.sort((a,b) => ownerRank(a) - ownerRank(b) || (a.tier === 'A' ? 0 : 1) - (b.tier === 'A' ? 0 : 1));
    for (const l of day1) {
      if (planned.length >= RUN_CAP || counts.day1 >= DAY1_CAP) break;
      if (MONEY_MENTION.test(`${l.subject || ''} ${l.email_body || ''}`)) {
        result.blockedMoneyCopy = [...(result.blockedMoneyCopy || []), l.lead_id];
        continue;
      }
      planned.push({ ...l, kind: 'day1', template: 'day1' });
    }
  }

  result.gate = { openHours, minsSinceLast: Math.round(minsSinceLast), daily: counts, planned: planned.length };
  result.sends = [];
  for (const item of planned) {
    if (DRY_RUN) { result.sends.push({ lead_id: item.lead_id, template: item.template, to: item.email, status: 'dry-run' }); continue; }
    const vars = { ...item, demo_url: DEMO_URL, sender_name: process.env.BREVO_SENDER_NAME || 'Adnan | MedspaDesk' };
    const subject = render(item.subject, vars);
    const text = render(item.email_body, vars);
    if (MONEY_MENTION.test(`${subject} ${text}`)) {
      result.sends.push({ lead_id: item.lead_id, template: item.template, status: 'skipped-money-copy' });
      continue;
    }
    const entry = { at: nowIso(), lead_id: item.lead_id, clinic_name: item.clinic_name,
      to: item.email, template: item.template, subject, status: 'sent', source: 'autopilot' };
    try {
      const data = await sendBrevo({ to: item.email, toName: item.owner_or_manager_name || item.clinic_name,
        subject, textContent: text, tags: ['medspadesk', item.kind, item.template, item.lead_id.toLowerCase()] });
      entry.messageId = data.messageId || null;
      appendLog(entry);
      if (item.kind === 'day1') counts.day1++; else counts.followup++;
      result.sends.push({ lead_id: item.lead_id, to: item.email, template: item.template, status: 'sent', messageId: entry.messageId });
    } catch (e) {
      entry.status = 'failed'; entry.error = String(e.message || e).slice(0, 400);
      appendLog(entry);
      result.sends.push({ lead_id: item.lead_id, to: item.email, template: item.template, status: 'failed', error: entry.error });
    }
    await sleep(1100);
  }

  // Persist state
  if (!DRY_RUN) {
    writeJson(path.join(STATE, 'outreach-suppression.json'), suppression);
    writeJson(path.join(STATE, 'outreach-replies.json'), replies);
    writeJson(path.join(STATE, 'last-gmail-check.json'), checkState);
    daily[t.date] = counts;
    writeJson(path.join(STATE, 'daily-counts.json'), daily);
  }
  result.committed = gitCommitState(`[autopilot] ${t.date} ${t.hour}ET sends=${result.sends.length} replies=${result.gmail?.replies || 0} optouts=${result.gmail?.suppressed || 0}`);
  console.log(JSON.stringify(result, null, 2));
}

main().catch(e => { console.error('Autopilot fatal:', e); process.exit(1); });
