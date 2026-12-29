#!/usr/bin/env node
/** Sync improved short copy + bounces into tracked cloud autopilot state. */
import fs from 'fs';
const STATE = 'scripts/outreach/state';
const read = p => JSON.parse(fs.readFileSync(p,'utf8'));
const write = (p,v) => fs.writeFileSync(p, JSON.stringify(v,null,2)+'\n');

const v30 = read('scripts/outreach/verified-30-batch.json');
const batchById = new Map(v30.map(x=>[x.lead_id,x]));
const master = read(`${STATE}/master-queue.json`);
const supp = read(`${STATE}/outreach-suppression.json`);

for (const l of master) {
  const src = batchById.get(l.lead_id);
  if (src) { l.subject = src.subject; l.email_body = src.email_body; }
  else {
    const name = (l.owner_or_manager_name && !/team|unknown/i.test(l.owner_or_manager_name))
      ? l.owner_or_manager_name.replace(/^(Dr\.?|Mr\.?|Ms\.?|Mrs\.?)\s*/i,'').trim().split(/[\s/,(]/)[0] : 'team';
    const greet = name === 'team' ? `Hi ${l.clinic_name} team` : `Hi ${name}`;
    const hook = (l.evidence || `serves ${l.city || 'your area'}`).split(' | ')[0].toLowerCase().replace(/\.$/,'').slice(0,140);
    l.subject = `Who answers ${l.clinic_name}'s site at 9 PM?`;
    l.email_body = `${greet} — quick question about ${l.clinic_name}${l.city ? ' ('+l.city+')' : ''}: who answers when a visitor checks your site at 9 PM?

I noticed ${hook}. I set up a small after-hours booking-request helper for med spas: answers FAQs, captures name/phone/service/preferred time, alerts your front desk — you still confirm every slot.

Want me to set up a ${l.clinic_name} version this week? Free to try for 30 days, then $199/month only if it's catching real requests.

Adnan
MedspaDesk
moadnanmoayyub@gmail.com

Reply "stop" and I won't email again.`;
  }
}
const known = new Set(supp.map(s=>(s.email||'').toLowerCase()));
// Owner-named, owner-email contacts first (higher reply rate than generic info@)
const ownerName = l => (l.owner_or_manager_name || '').trim();
const cleanOwner = l => ownerName(l) && !/team|unknown|\/|,|injector/i.test(ownerName(l)) && ownerName(l).split(/\s+/).length <= 3;
const rank = l => (cleanOwner(l) ? 0 : ownerName(l) && !/team|unknown/i.test(ownerName(l)) ? 1 : 2);
const clean = master.filter(l => !known.has((l.email || '').toLowerCase()));
clean.sort((a,b) => rank(a) - rank(b) || (a.tier === 'A' ? 0 : 1) - (b.tier === 'A' ? 0 : 1));
write(`${STATE}/master-queue.json`, clean);
for (const [email, reason] of [
  ['info@pielaesthetics.co','Brevo soft bounce: no MX for pielaesthetics.co'],
  ['info@embermedicalspa.com','Brevo soft bounce: no MX for embermedicalspa.com']
]) {
  if (!known.has(email)) { supp.push({ email, reason, at: new Date().toISOString() }); known.add(email); }
}
write(`${STATE}/outreach-suppression.json`, supp);
console.log(JSON.stringify({ master: clean.length, suppression: supp.length, ownerFirst: clean.slice(0,10).map(x=>x.clinic_name+' <'+x.email+'>') }, null, 2));
