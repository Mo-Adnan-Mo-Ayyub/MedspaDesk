#!/usr/bin/env node
/** Upgrade unsent V30 copy to short, plain-text, no-link, direct-offer format. */
import fs from 'fs';
const qPath = 'scripts/outreach/verified-30-batch.json';
const log = JSON.parse(fs.readFileSync('data/outreach-log.json','utf8'));
const sent = new Set(log.filter(x => x.status === 'sent').map(x => x.lead_id));
const q = JSON.parse(fs.readFileSync(qPath,'utf8'));
let changed = 0;
for (const l of q) {
  if (sent.has(l.lead_id)) continue;
  const name = l.owner_or_manager_name && !['team','Leslie / Melissa','Dr. Khan'].includes(l.owner_or_manager_name)
    ? l.owner_or_manager_name.split(' ')[0] : 'team';
  const greet = name === 'team' ? `Hi ${l.clinic_name} team` : `Hi ${name}`;
  const shortHook = (l.evidence || '').split(' | ')[0].toLowerCase().replace(/\.$/,'').slice(0,140);
  l.email_body = `${greet} — quick question about ${l.clinic_name} (${l.city}): who answers when a visitor checks your site at 9 PM?

I noticed ${shortHook}. I set up a small after-hours booking-request helper for med spas: answers FAQs, captures name/phone/service/preferred time, alerts your front desk — you still confirm every slot.

Want me to set up a ${l.clinic_name} version this week? Free to try for 30 days, then $199/month only if it's catching real requests.

Adnan
MedspaDesk
moadnanmoayyub@gmail.com

Reply "stop" and I won't email again.`;
  l.subject = `Who answers ${l.clinic_name}'s site at 9 PM?`;
  changed++;
}
fs.writeFileSync(qPath, JSON.stringify(q, null, 2));
// Sync CSV
const header = ['lead_id','clinic_name','city','state','front_desk_email','website_url','evidence_url','tier','status','subject','email_body','verified_source','evidence'];
const esc = v => { const s=String(v??''); return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
fs.writeFileSync('scripts/outreach/verified-30-batch.csv',
  [header.join(','), ...q.map(r=>header.map(h=>esc(r[h]??'')).join(','))].join('\n') + '\n');
console.log('rewrote ' + changed + ' unsent leads');
