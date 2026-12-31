#!/usr/bin/env node
/**
 * End-of-day report (IST calendar day = Brevo account timezone).
 *
 * Sources of truth:
 *  - data/outreach-log.json                     clinic send log (status sent/failed/void)
 *  - career/applications-log.json               job email application log
 *  - scripts/outreach/volume-verified.json      clinic lead pool
 *  - career/job-contacts.json                   job contact pool
 *  - career/portal-queue.csv + portal-submissions-log.csv  portal queue + attempts
 *  - Brevo /v3/account + /v3/smtp/statistics/aggregatedReport
 *
 * Writes career/eod-<IST-date>.md and prints the report.
 * Run: node scripts/jobs/eod-report.mjs
 */
import fs from 'fs';
import path from 'path';
import { SHARED_DAILY_CAP, istDateOf, countSentOnIstDay, norm, readJson, getBrevoQuota } from './quota.mjs';

const ROOT = process.cwd();
const TZ = 'Asia/Kolkata';
const today = istDateOf();

// Load .env.local (Brevo key) without overwriting existing env vars
try {
  const envPath = path.join(ROOT, '.env.local');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
    }
  }
} catch {}

// Minimal CSV parser (handles quoted fields with commas / escaped quotes)
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', inQuotes = false;
  const s = String(text || '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false;
      } else cell += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); cell = ''; rows.push(row); row = []; }
    else if (c !== '\r') cell += c;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  if (!rows.length) return [];
  const header = rows[0].map(h => h.trim());
  return rows.slice(1).filter(r => r.some(x => x.trim() !== '')).map(r => {
    const o = {};
    header.forEach((h, i) => { o[h] = (r[i] ?? '').trim(); });
    return o;
  });
}
function tally(list, keyFn) {
  const m = {};
  for (const x of list) { const k = keyFn(x) || 'unknown'; m[k] = (m[k] || 0) + 1; }
  return m;
}
function fmtTally(m) {
  return Object.entries(m).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}=${v}`).join(', ') || 'none';
}

// ---------- clinic log ----------
const clinicLog = readJson(path.join(ROOT, 'data', 'outreach-log.json'), []);
const clinicToday = clinicLog.filter(l => l && l.at && istDateOf(l.at) === today);
const clinicSentToday = countSentOnIstDay(clinicLog, today);
const clinicFailedToday = clinicToday.filter(l => l.status === 'failed').length;
const clinicStatuses = tally(clinicLog, l => l.status);
const clinicDelivery = tally(clinicLog.filter(l => l.status === 'sent' && l.delivery), l => l.delivery);
const clinicFailedTotal = clinicLog.filter(l => l.status === 'failed').length;

// ---------- job email log ----------
const allJobLog = readJson(path.join(ROOT, 'career', 'applications-log.json'), []);
const jobLog = allJobLog.filter(l => l && l.company !== 'SELF-TEST (ignore)');
const jobSentToday = countSentOnIstDay(jobLog, today);
const jobFailedToday = jobLog.filter(l => l.at && istDateOf(l.at) === today && l.status !== 'sent').length;
const jobStatuses = tally(jobLog, l => l.status);
const jobDelivery = tally(jobLog.filter(l => l.status === 'sent' && l.delivery), l => l.delivery);

// ---------- suppression ----------
const suppLocal = readJson(path.join(ROOT, 'data', 'outreach-suppression.json'), []);
const suppState = readJson(path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-suppression.json'), []);
const suppUnion = new Set([...suppLocal, ...suppState].map(s => norm(s.email || s)));

// ---------- clinic eligible pool (mirrors volume-send.mjs) ----------
const DIRECTORY_HOSTS = new Set(['threebestrated.com', 'spagrades.com', 'welil.com', 'yelp.com', 'bookings.withcherry.com', 'facebook.com']);
function isDirectory(url) { try { return DIRECTORY_HOSTS.has(new URL(url || '').hostname.replace(/^www\./, '')); } catch { return false; } }
const volumeLeads = readJson(path.join(ROOT, 'scripts', 'outreach', 'volume-verified.json'), []);
const stateLog = readJson(path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-log.json'), []);
const combinedClinicLog = [...clinicLog, ...stateLog];
const voidKeys = new Set(combinedClinicLog.filter(l => l && l.status === 'void-nodelivery').map(l => `${l.lead_id}|${l.template}`));
const sentEmails = new Set(combinedClinicLog.filter(l => l && l.status === 'sent' && l.to && !voidKeys.has(`${l.lead_id}|${l.template}`)).map(l => norm(l.to)));
const sentIds = new Set(combinedClinicLog.filter(l => l && l.status === 'sent' && !voidKeys.has(`${l.lead_id}|${l.template}`)).map(l => l.lead_id));
const masterQueue = new Set(readJson(path.join(ROOT, 'scripts', 'outreach', 'state', 'master-queue.json'), []).map(l => norm(l.email)));
let clinicEligible = 0;
const seenClinic = new Set();
for (const l of volumeLeads) {
  const e = norm(l.email);
  if (!e || !e.includes('@') || seenClinic.has(e) || suppUnion.has(e) || sentEmails.has(e) || masterQueue.has(e) || sentIds.has(l.lead_id)
    || isDirectory(l.evidence_url || l.website_url)) continue;
  seenClinic.add(e);
  clinicEligible++;
}
const clinicPool = volumeLeads.length;

// ---------- job eligible pool ----------
const jobContacts = readJson(path.join(ROOT, 'career', 'job-contacts.json'), []);
const appliedEmails = new Set(jobLog.map(x => norm(x.email)));
const appliedCompanies = new Set(jobLog.map(x => norm(x.company)));
const jobEligibleList = jobContacts.filter(c => {
  const e = norm(c.email);
  return e && e.includes('@') && !appliedEmails.has(e) && !appliedCompanies.has(norm(c.company)) && !suppUnion.has(e);
});
const jobEligible = jobEligibleList.length;

// ---------- portals ----------
const queuePath = path.join(ROOT, 'career', 'portal-queue.csv');
const queueRows = fs.existsSync(queuePath) ? parseCsv(fs.readFileSync(queuePath, 'utf8')) : [];
const queueStatuses = tally(queueRows, r => r.status);
const subLogPath = path.join(ROOT, 'career', 'portal-submissions-log.csv');
const subRows = fs.existsSync(subLogPath) ? parseCsv(fs.readFileSync(subLogPath, 'utf8')) : [];
const latestByUrl = new Map();
for (const r of subRows) if (r.url) latestByUrl.set(r.url, r);
const latestResults = tally([...latestByUrl.values()], r => r.result);
const submittedUrls = [...latestByUrl.values()].filter(r => r.result === 'SUBMITTED').length;

// ---------- Brevo ----------
const apiKey = process.env.BREVO_API_KEY;
const quota = await getBrevoQuota(apiKey);
const credits = quota ? quota.credits : null;
let brevoStats = null;
if (apiKey) {
  try {
    const url = `https://api.brevo.com/v3/smtp/statistics/aggregatedReport?startDate=${today}&endDate=${today}`;
    const res = await fetch(url, { headers: { accept: 'application/json', 'api-key': apiKey }, signal: AbortSignal.timeout(15000) });
    if (res.ok) {
      const j = await res.json();
      const r = Array.isArray(j.reports) ? j.reports[0] : (j.reports || j);
      if (r && typeof r === 'object') brevoStats = r;
    }
  } catch {}
}

const loggedToday = clinicSentToday + jobSentToday;
const lines = [
  `# EOD Report — ${today} (IST, Brevo account day)`,
  ``,
  `Generated: ${new Date().toISOString()}`,
  ``,
  `## Sent today`,
  `- Clinic emails: **${clinicSentToday}** / 200 daily cap (failed today: ${clinicFailedToday})`,
  `- Job email applications: **${jobSentToday}** / 100 daily cap${jobFailedToday ? ` (failed today: ${jobFailedToday})` : ''}`,
  `- Total logged sends today: **${loggedToday}** / ${SHARED_DAILY_CAP} shared Brevo free-plan budget`,
  `- Brevo remaining credits (live): ${credits === null ? 'unavailable' : credits}`,
  ``,
  `## Brevo delivery (today, IST)`,
  brevoStats
    ? `- Requests: ${brevoStats.requests ?? 'n/a'}, delivered: ${brevoStats.delivered ?? 'n/a'}, hard bounces: ${brevoStats.hardBounces ?? 'n/a'}, soft bounces: ${brevoStats.softBounces ?? 'n/a'}, blocked: ${brevoStats.blocked ?? 'n/a'}, unique opens: ${brevoStats.uniqueOpens ?? 'n/a'}, unsubscribed: ${brevoStats.unsubscribed ?? 'n/a'}`
    : `- Brevo aggregated stats unavailable for today (or no sends recorded yet)`,
  `- Logged-send delivery annotations (all time): clinic ${fmtTally(clinicDelivery)}; jobs ${fmtTally(jobDelivery)}`,
  ``,
  `## Portal submissions`,
  `- Queue rows: ${queueRows.length} — ${fmtTally(queueStatuses)}`,
  `- Attempts logged: ${subRows.length}; unique URLs tried: ${latestByUrl.size}; latest result by URL: ${fmtTally(latestResults)}`,
  `- Confirmed submissions (SUBMITTED): ${submittedUrls}`,
  `- CAPTCHA/login-blocked portals need your manual click in headed mode: \`python scripts/jobs/portal-submit.py --headed --retry-blocked --manual-wait 180 --limit 10\``,
  ``,
  `## Pools / pipeline`,
  `- Clinic verified pool: ${clinicPool}; eligible right now (not sent/suppressed/directory): **${clinicEligible}**`,
  `  - At 200/day clinic cap, eligible pool lasts ~${(clinicEligible / 200).toFixed(1)} days.`,
  `- Job contacts: ${jobContacts.length}; eligible right now (not applied/suppressed): **${jobEligible}**`,
  `  - At up to 100/day email applications, eligible pool lasts ~${(jobEligible / 100).toFixed(1)} days.`,
  `- Suppression list: local ${suppLocal.length}, state ${suppState.length}, union ${suppUnion.size}`,
  ``,
  `## Cumulative`,
  `- Clinic log (${clinicLog.length} entries): ${fmtTally(clinicStatuses)}; failed total ${clinicFailedTotal}`,
  `- Job log (${jobLog.length} entries, excl. self-test): ${fmtTally(jobStatuses)}`,
  `- Reminder: voids are not deliverable failures; reconciled sends count as sent and are not re-sent.`,
  ``,
  `## Tomorrow`,
  `- 10:00 IST job lane: portal-harvest → harvest-contacts → send-applications (≤100, shared quota) → portal-submit.`,
  `- 18:30 IST clinic lane: volume-send (≤200, shared quota, business-hours guarded).`,
  `- Watch Gmail for replies/STOPs; Brevo bounce/unsubscribe sync runs via volume-engagement.mjs and cloud-sync.mjs.`,
];
const out = path.join(ROOT, 'career', `eod-${today}.md`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n') + '\n');
console.log(lines.join('\n'));
