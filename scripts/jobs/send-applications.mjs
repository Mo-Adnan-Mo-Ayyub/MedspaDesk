#!/usr/bin/env node
/**
 * Personalized job-application email sender (Brevo, with resume PDF attachment).
 *
 * Reads career/job-contacts.json + career/profile.json, generates a per-company
 * tailored cover letter from resume facts (company/role/market variables +
 * hash-rotated proof bullets), attaches the market-matched resume PDF, and
 * sends via Brevo with dedupe + suppression + daily cap + stagger.
 *
 * Usage:
 *   node scripts/jobs/send-applications.mjs --dry-run
 *   node scripts/jobs/send-applications.mjs --self-test          (1 test to your own inbox)
 *   node scripts/jobs/send-applications.mjs --limit 25 --interval-sec 20 --daily-cap 25
 *
 * Portal applications needing logins/CAPTCHAs are NOT automated here (accounts stay yours);
 * this covers the email-application channel end-to-end.
 */
import fs from 'fs';
import path from 'path';
import { countSentOnIstDay, istDateOf, getBrevoQuota, remainingAllowed, SHARED_DAILY_CAP } from './quota.mjs';

const ROOT = process.cwd();
const CAREER = path.join(ROOT, 'career');
const CONTACTS = path.join(CAREER, 'job-contacts.json');
const PROFILE = path.join(CAREER, 'profile.json');
const LOG = path.join(CAREER, 'applications-log.json');
const SUPP_FILES = [
  path.join(ROOT, 'data', 'outreach-suppression.json'),
  path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-suppression.json'),
];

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
  return `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.6;color:#111">${esc(text).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('')}</div>`;
}
function hashIdx(seed, n) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return h % n;
}

const PROOF_BULLETS = [
  'Migrated 10+ Azure PostgreSQL production databases (Single to Flexible Server) with minimal downtime and ~40% database cost saved, rollback-ready via automated pre-migration checks in Bash.',
  'Built blue-green deployment automation on AWS with Terraform (ALB listener cutover gated by automated health checks) — zero-downtime releases with instant rollback, provisioning time cut ~60%.',
  'Cut Java deploy time from 25 to 8 minutes by owning GitLab CI/CD and Jenkins pipelines for production microservices.',
  'Cut overall cloud spend ~18% with a cost-optimization framework across Azure and AWS, including automated secret rotation for 12 service principals.',
  'Founded Moshyn, an AWS cost-optimization SaaS (13 automated waste detectors, EC2/Docker/PostgreSQL, GitHub Actions CI/CD) — product, infrastructure, and go-to-market owned end-to-end.',
];

const SUBJECTS = [
  (c, p) => `Application: ${c.role} — ${p.firstName} | AWS/Azure, Terraform, CI/CD`,
  (c, p) => `${c.company} — ${c.role} application from ${p.firstName} (cost + reliability focus)`,
  (c, p) => `Applying: ${c.role} at ${c.company} — 3 yrs production AWS/Azure`,
];

const TZ_LINE = {
  UAE: 'Based in Pune (IST) — 1.5 hours ahead of UAE time, so full overlap with your workday.',
  Singapore: 'Based in Pune (IST) — 2.5 hours behind SGT, with full overlap across both workdays.',
  Europe: 'Based in Pune (IST) — 4–6 hours of daily overlap with EMEA; async-first with documented runbooks.',
};

function compose(contact, profile) {
  const seed = `${contact.company}|${contact.email}`;
  const bullets = [0, 1, 2, 3, 4]
    .sort((a, b) => hashIdx(`${seed}${a}`, 100) - hashIdx(`${seed}${b}`, 100))
    .slice(0, 3)
    .map(i => `- ${PROOF_BULLETS[i]}`)
    .join('\n');
  const founderLine = hashIdx(seed, 2) === 0
    ? '\nAs founder of Moshyn I also own the FinOps mindset end-to-end — pricing, product, and infrastructure.'
    : '';
  const subject = SUBJECTS[hashIdx(seed, SUBJECTS.length)](contact, profile);
  const opening = contact.speculative
    ? `I would like to be considered for ${contact.role} roles at ${contact.company}. I am a DevOps Engineer with 3 years running production infrastructure on AWS and Azure, delivered as code with Terraform and CI/CD.`
    : `I am applying for the ${contact.role} opening. I am a DevOps Engineer with 3 years running production infrastructure on AWS and Azure, delivered as code with Terraform and CI/CD.`;
  const text = `Hello ${contact.company} team,

${opening}

Why my experience fits this role:
${bullets}${founderLine}

${TZ_LINE[contact.market] || TZ_LINE.Europe} My current certifications in progress are AWS Solutions Architect Associate (SAA-C03) and Azure AZ-104; my production work is my proof today.

My resume is attached. I would welcome a short technical discussion — I am happy to walk through the migration and blue-green projects above in detail.

${profile.name}
${profile.location}
${profile.email} | ${profile.phone}
LinkedIn: ${profile.linkedin} | GitHub: ${profile.github} | ${profile.site}

Reply STOP and I will not email again.`;
  return { subject, text };
}

let SENDER_NAME = 'Adnan';

async function sendBrevo({ to, toName, subject, textContent, htmlContent, tags, attachments }) {
  const payload = JSON.stringify({
    sender: { name: SENDER_NAME, email: process.env.BREVO_SENDER_EMAIL },
    to: [{ email: to, name: toName || to }],
    replyTo: { name: SENDER_NAME, email: process.env.BREVO_REPLY_TO || process.env.BREVO_SENDER_EMAIL },
    subject, htmlContent, textContent, tags,
    ...(attachments && attachments.length ? { attachments } : {}),
  });
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST', signal: AbortSignal.timeout(30000),
        headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': process.env.BREVO_API_KEY },
        body: payload,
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

function resumeAttachment(contact) {
  const p = path.join(CAREER, 'resumes', contact.resume);
  if (!fs.existsSync(p)) throw new Error(`Resume PDF missing: ${p} (run Edge print-to-pdf on career/resumes/*.html)`);
  const files = [{ name: contact.resume, content: fs.readFileSync(p).toString('base64') }];
  // Attach the market-matched cover letter PDF when present (body carries the company-tailored letter too)
  const coverName = { 'uae-devops.pdf': 'uae-cover-letter.pdf', 'singapore-cloud.pdf': 'singapore-cover-letter.pdf', 'eu-remote-devops.pdf': 'eu-remote-cover-letter.pdf' }[contact.resume];
  const coverPath = coverName ? path.join(CAREER, 'resumes', coverName) : null;
  if (coverPath && fs.existsSync(coverPath)) {
    files.push({ name: 'Adnan-Cover-Letter.pdf', content: fs.readFileSync(coverPath).toString('base64') });
  }
  return files;
}

async function main() {
  loadEnv();
  const profile = readJson(PROFILE, null);
  if (!profile) throw new Error('career/profile.json missing');
  const dryRun = arg('dry-run') === 'true';
  const selfTest = arg('self-test') === 'true';
  const limit = Number(arg('limit', '500'));
  const intervalSec = Number(arg('interval-sec', '20'));
  const dailyCap = Number(arg('daily-cap', '100'));
  SENDER_NAME = profile.name || 'Adnan';

  const contacts = readJson(CONTACTS, []);
  const log = readJson(LOG, []);
  const suppSet = new Set();
  for (const f of SUPP_FILES) for (const s of readJson(f, [])) suppSet.add(norm(s.email));
  const appliedEmails = new Set(log.filter(l => l.status === 'sent').map(l => norm(l.email)));
  const appliedCompanies = new Set(log.filter(l => l.status === 'sent').map(l => norm(l.company)));
  // Shared Brevo budget: 300/day across clinic (200) + jobs (100), counted on the IST calendar day.
  const todayIst = istDateOf();
  const sentToday = countSentOnIstDay(log, todayIst);
  const clinicLog = readJson(path.join(ROOT, 'data', 'outreach-log.json'), []);
  const clinicSentToday = countSentOnIstDay(clinicLog, todayIst);
  const quota = await getBrevoQuota(process.env.BREVO_API_KEY);
  const credits = quota ? quota.credits : null;
  const remainingToday = remainingAllowed({ ownSentToday: sentToday, otherSentToday: clinicSentToday, dailyCap, credits });
  // Skip contacts that already failed 3+ times (bad mailbox etc.)
  const failCounts = new Map();
  for (const l of log) if (l.status === 'failed') failCounts.set(norm(l.email), (failCounts.get(norm(l.email)) || 0) + 1);

  const eligibleAll = contacts.filter(c => c.email && !appliedEmails.has(norm(c.email)) && !appliedCompanies.has(norm(c.company)) && !suppSet.has(norm(c.email)) && (failCounts.get(norm(c.email)) || 0) < 3);
  // One application per company per run (prevents duplicate sends to e.g. careers@ + info@)
  const seenCompanies = new Set();
  const eligible = eligibleAll.filter(c => { const k = norm(c.company); if (seenCompanies.has(k)) return false; seenCompanies.add(k); return true; });
  const batch = selfTest ? [{ company: 'SELF-TEST (ignore)', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf', email: profile.email }] : eligible.slice(0, limit);
  const planned = selfTest ? batch : batch.slice(0, remainingToday);

  console.log(JSON.stringify({ dryRun, selfTest, senderName: SENDER_NAME, contacts: contacts.length, eligible: eligible.length, planned: planned.length, sentToday, clinicSentToday, todayIst, sharedCap: SHARED_DAILY_CAP, brevoCredits: credits, remainingToday, dailyCap, intervalSec }, null, 2));
  if (dryRun) {
    for (const c of planned.slice(0, 10)) {
      const { subject, text } = compose(c, profile);
      console.log(`\n--- ${c.company} <${c.email}> | ${contactResumeName(c)}`);
      console.log(`Subject: ${subject}`);
      console.log(text.split('\n').slice(0, 8).join('\n') + '\n  ...');
    }
    return;
  }

  let sent = 0, failed = 0;
  for (const c of planned) {
    const { subject, text } = compose(c, profile);
    const entry = {
      at: new Date().toISOString(), company: c.company, market: c.market, role: c.role,
      email: norm(c.email), resume: c.resume, subject, status: 'sent', source: 'job-apply-send',
    };
    try {
      const data = await sendBrevo({
        to: norm(c.email), toName: `${c.company} Hiring Team`, subject,
        textContent: text, htmlContent: toHtml(text),
        tags: ['job-apply', c.company.toLowerCase().replace(/[^a-z0-9]+/g, ''), (c.market || '').toLowerCase()],
        attachments: resumeAttachment(c),
      });
      entry.messageId = data.messageId || null;
      log.push(entry); writeJson(LOG, log);
      console.log(`SENT ${++sent} ${c.company} <${c.email}> (${c.resume})`);
    } catch (err) {
      entry.status = 'failed';
      entry.error = String(err.message || err).slice(0, 400);
      log.push(entry); writeJson(LOG, log);
      console.error(`FAILED ${c.company} <${c.email}>: ${entry.error}`);
      failed++;
    }
    if (intervalSec > 0) await sleep(intervalSec * 1000);
  }
  console.log(JSON.stringify({ sent, failed }, null, 2));
  function contactResumeName(c) { return c.resume; }
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
