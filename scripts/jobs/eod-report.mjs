#!/usr/bin/env node
/**
 * End-of-day report: today's clinic sends, job applications, portal packs,
 * cumulative totals, and quota status. Writes career/eod-<UTCdate>.md.
 * Run: node scripts/jobs/eod-report.mjs
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const today = new Date().toISOString().slice(0, 10);
function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return f; } }

const clinicLog = readJson(path.join(ROOT, 'data', 'outreach-log.json'), []);
const jobLog = readJson(path.join(ROOT, 'career', 'applications-log.json'), []);
const queuePath = path.join(ROOT, 'career', 'portal-queue.csv');
const queueText = fs.existsSync(queuePath) ? fs.readFileSync(queuePath, 'utf8') : '';

const clinicToday = clinicLog.filter(l => (l.at || '').startsWith(today) && l.status === 'sent');
const clinicVoid = clinicLog.filter(l => l.status === 'void-nodelivery').length;
const jobsToday = jobLog.filter(l => (l.at || '').startsWith(today) && l.status === 'sent' && l.company !== 'SELF-TEST (ignore)');
const jobsVoid = jobLog.filter(l => l.status === 'void-limit').length;
const portalReady = (queueText.match(/READY-TO-SUBMIT/g) || []).length;

const lines = [
  `# EOD Report — ${today} (UTC)`,
  ``,
  `## Sent today`,
  `- Clinic emails: ${clinicToday.length} (quota plan: 200/day)`,
  `- Job applications (email): ${jobsToday.length} (quota plan: 100/day)`,
  `- Brevo total today: ${clinicToday.length + jobsToday.length} / 300 free-plan budget`,
  ``,
  `## Portals`,
  `- Application packs ready to submit: ${portalReady} (career/portal-packs/, queue in career/portal-queue.csv)`,
  `- Portal submits needing your account click: see queue (READY-TO-SUBMIT rows)`,
  ``,
  `## Cumulative / repair state`,
  `- Clinic in outreach log: sent=${clinicLog.filter(l => l.status === 'sent').length}, void-nodelivery=${clinicVoid} (auto-resend on next runs)`,
  `- Job applications in log: sent=${jobLog.filter(l => l.status === 'sent').length}, void-limit=${jobsVoid} (auto-resend on next runs)`,
  ``,
  `## Tomorrow`,
  `- Clinic batch continues at 200/day cap until pool clears; follow-ups share the clinic bucket.`,
  `- Job autopilot: harvest + send up to 100/day; portal harvest adds fresh packs daily.`,
  `- Watch Gmail for replies (clinics + recruiters); forward STOPs to suppress.`,
];
const out = path.join(ROOT, 'career', `eod-${today}.md`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n') + '\n');
console.log(lines.join('\n'));
