#!/usr/bin/env node
/**
 * One-off reconciliation after the Dec 30 "void" incident.
 *
 * Brevo events prove the 211 clinic + 27 job sends marked void were actually
 * accepted (requests event) and mostly delivered; deliveries were merely queued.
 * This script:
 *   - removes the duplicate void twin entries from data/outreach-log.json
 *   - attaches delivery status (delivered/hardBounce/softBounce) to clinic + job log entries
 *   - converts job 'void-limit' entries back to 'sent'
 *   - suppresses all hard/soft bounces, spam and unsubscribe addresses in both suppression files
 *
 * Inputs: career/_ev-volume.json, career/_ev-job.json (from verify-brevo-events.mjs)
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const p = (...x) => path.join(ROOT, ...x);
const read = f => JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, ''));
const write = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 2) + '\n');
const norm = e => (e || '').toLowerCase().trim();

const evV = read(p('career', '_ev-volume.json')).emails;
const evJ = read(p('career', '_ev-job.json')).emails;
const CLINIC_LOG = p('data', 'outreach-log.json');
const STATE_LOG = p('scripts', 'outreach', 'state', 'outreach-log.json');
const JOB_LOG = p('career', 'applications-log.json');
const SUPP_FILES = [p('data', 'outreach-suppression.json'), p('scripts', 'outreach', 'state', 'outreach-suppression.json')];

function deliveryFrom(events) {
  if (!events || !events.length) return null;
  if (events.includes('delivered')) return 'delivered';
  if (events.includes('hardBounces')) return 'hardBounce';
  if (events.includes('softBounces')) return 'softBounce';
  if (events.includes('deferred')) return 'deferred';
  if (events.includes('requests')) return 'requested';
  if (events.includes('error')) return 'error';
  return null;
}

// --- clinic log: drop duplicate void twins, annotate delivery ---
const log = read(CLINIC_LOG);
const sentKey = new Set(log.filter(l => l.status === 'sent').map(l => `${l.lead_id}|${l.template}|${l.at}|${l.messageId}`));
const before = log.length;
const cleaned = log.filter(l => !(l.status === 'void-nodelivery' && sentKey.has(`${l.lead_id}|${l.template}|${l.at}|${l.messageId}`)));
let annotated = 0;
for (const l of cleaned) {
  if (l.status !== 'sent' || l.template !== 'volume300') continue;
  const d = deliveryFrom(evV[norm(l.to)]);
  if (d) { l.delivery = d; l.brevoVerifiedAt = new Date().toISOString(); annotated++; }
}
write(CLINIC_LOG, cleaned);

// --- state log: annotate delivery too (statuses there are already 'sent') ---
const stateLog = read(STATE_LOG);
for (const l of stateLog) {
  if (l.status !== 'sent' || l.template !== 'volume300') continue;
  const d = deliveryFrom(evV[norm(l.to)]);
  if (d) { l.delivery = d; l.brevoVerifiedAt = new Date().toISOString(); }
}
write(STATE_LOG, stateLog);

// --- job log: void-limit -> sent with delivery info ---
const jobs = read(JOB_LOG);
let flipped = 0;
for (const j of jobs) {
  if (j.status !== 'void-limit') continue;
  j.status = 'sent';
  j.delivery = deliveryFrom(evJ[norm(j.email)]) || 'requested';
  j.brevoVerifiedAt = new Date().toISOString();
  delete j.voidReason;
  flipped++;
}
write(JOB_LOG, jobs);

// --- suppression: bounces / spam / unsubscribe from both tags ---
const additions = [];
const seen = new Set();
const collect = (emailsMap, tag) => {
  for (const [email, events] of Object.entries(emailsMap)) {
    let reason = null;
    if (events.includes('hardBounces')) reason = `Brevo hard bounce (${tag})`;
    else if (events.includes('softBounces')) reason = `Brevo soft bounce (${tag})`;
    else if (events.includes('spam') || events.includes('complaint')) reason = `Brevo spam report (${tag})`;
    else if (events.includes('unsubscribed')) reason = `Brevo unsubscribe (${tag})`;
    if (reason && !seen.has(email)) { seen.add(email); additions.push({ email, reason, at: new Date().toISOString() }); }
  }
};
collect(evV, 'clinic');
collect(evJ, 'jobs');

let suppAdded = 0;
for (const f of SUPP_FILES) {
  const supp = read(f);
  const have = new Set(supp.map(s => norm(s.email)));
  for (const a of additions) {
    if (have.has(a.email)) continue;
    supp.push(a); have.add(a.email); suppAdded++;
  }
  write(f, supp);
}

// --- fix duplicate lead_id in verified pool (VOL-302 appears twice for 2 clinics) ---
const VF = p('scripts', 'outreach', 'volume-verified.json');
const verified = read(VF);
const seenIds = new Map();
let idFixed = 0;
for (const l of verified) {
  if (!seenIds.has(l.lead_id)) { seenIds.set(l.lead_id, l.email); continue; }
  if (seenIds.get(l.lead_id) !== l.email) {
    const old = l.lead_id;
    l.lead_id = `${old}B`;
    idFixed++;
  }
}
if (idFixed) write(VF, verified);

console.log(JSON.stringify({
  clinicLog: { before, after: cleaned.length, removedDuplicateVoidTwins: before - cleaned.length, annotated },
  jobs: { flipped, statuses: jobs.reduce((a, j) => (a[j.status] = (a[j.status] || 0) + 1, a), {}) },
  suppressionAdded: additions.length, suppressionEntriesWritten: suppAdded,
  verifiedLeadIdsFixed: idFixed,
  sampleSuppression: additions.slice(0, 3),
}, null, 2));
