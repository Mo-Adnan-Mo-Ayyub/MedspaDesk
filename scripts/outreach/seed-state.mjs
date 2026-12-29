#!/usr/bin/env node
/** Seed tracked autopilot state from local outreach data (idempotent). */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'scripts', 'outreach');
const STATE = path.join(OUT, 'state');
fs.mkdirSync(STATE, { recursive: true });

function readJson(p, fallback) {
  try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; }
}
function writeJson(p, v) { fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); }
function nowIso() { return new Date().toISOString(); }
function parse(line){const out=[]; let cur=''; let q=false; for(let i=0;i<line.length;i++){const c=line[i],n=line[i+1]; if(q){if(c==='"'&&n==='"'){cur+='"';i++;continue;} if(c==='"'){q=false;continue;} cur+=c; continue;} if(c==='"'){q=true;continue;} if(c===','){out.push(cur);cur='';continue;} cur+=c;} out.push(cur); return out;}
function csv(file){
  const lines=fs.readFileSync(file,'utf8').trim().split(/\r?\n/);
  const h=parse(lines[0]);
  return lines.slice(1).map(l=>Object.fromEntries(h.map((k,i)=>[k,parse(l)[i]||''])));
}

// Copy local log & suppression into tracked state (deduped by lead_id+template / email)
const localLog = readJson(path.join(ROOT, 'data', 'outreach-log.json'), []);
const stateLog = readJson(path.join(STATE, 'outreach-log.json'), []);
const seen = new Set(stateLog.map(e => `${e.lead_id}|${e.template}|${e.at}`));
for (const e of localLog) {
  const k = `${e.lead_id}|${e.template}|${e.at}`;
  if (!seen.has(k)) { stateLog.push(e); seen.add(k); }
}
// Reserve the 30 in-flight verified leads so cloud autopilot won't duplicate them
const loggedIds = new Set(stateLog.map(e => `${e.lead_id}|${e.template}`));
const batch30Init = readJson(path.join(OUT, 'verified-30-batch.json'), []);
for (const l of batch30Init) {
  const k = `${l.lead_id}|day1`;
  if (!loggedIds.has(k)) {
    stateLog.push({ at: nowIso(), lead_id: l.lead_id, clinic_name: l.clinic_name,
      to: l.email, template: 'day1', subject: l.subject, status: 'queued', source: 'local-batch' });
    loggedIds.add(k);
  }
}
writeJson(path.join(STATE, 'outreach-log.json'), stateLog);

const localSupp = readJson(path.join(ROOT, 'data', 'outreach-suppression.json'), []);
const stateSupp = readJson(path.join(STATE, 'outreach-suppression.json'), []);
const suppEmails = new Set(stateSupp.map(s => (s.email||'').toLowerCase().trim()));
for (const s of localSupp) {
  const e = (s.email||'').toLowerCase().trim();
  if (e && !suppEmails.has(e)) { stateSupp.push(s); suppEmails.add(e); }
}
writeJson(path.join(STATE, 'outreach-suppression.json'), stateSupp);

if (!fs.existsSync(path.join(STATE, 'outreach-replies.json'))) writeJson(path.join(STATE, 'outreach-replies.json'), []);
if (!fs.existsSync(path.join(STATE, 'last-gmail-check.json'))) writeJson(path.join(STATE, 'last-gmail-check.json'), { checked_at: new Date().toISOString(), message_ids: [] });
if (!fs.existsSync(path.join(STATE, 'daily-counts.json'))) writeJson(path.join(STATE, 'daily-counts.json'), {});
if (!fs.existsSync(path.join(STATE, 'last-research.json'))) writeJson(path.join(STATE, 'last-research.json'), { last_date: '' });
if (!fs.existsSync(path.join(STATE, 'discovered-queue.json'))) writeJson(path.join(STATE, 'discovered-queue.json'), []);

// Master queue = verified-30-batch + remaining verified from CSVs + discovered
const sentIds = new Set(stateLog.filter(e => e.status === 'sent' && e.template === 'day1').map(e => e.lead_id));
const batch30 = readJson(path.join(OUT, 'verified-30-batch.json'), []);
const discovered = readJson(path.join(STATE, 'discovered-queue.json'), []);
const master = [];
const emailSeen = new Set();
function add(lead) {
  const e = (lead.email || '').toLowerCase().trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e)) return;
  if (sentIds.has(lead.lead_id) || suppEmails.has(e) || emailSeen.has(e)) return;
  emailSeen.add(e);
  master.push(lead);
}
for (const l of [...batch30, ...discovered]) add(l);

// Build personalised entries for remaining verified CSV leads (Dallas/Houston/Miami)
for (const f of ['miami-master-leads.csv','dallas-verified-leads.csv','houston-verified-leads.csv']) {
  const p = path.join(OUT, f);
  if (!fs.existsSync(p)) continue;
  for (const r of csv(p)) {
    const e = (r.front_desk_email || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || /placeholder|not verified|do not outreach/i.test(r.notes || '')) continue;
    const name = (r.owner_or_manager_name && !/unknown/i.test(r.owner_or_manager_name))
      ? r.owner_or_manager_name.split('/')[0].trim().split(' ')[0] : 'team';
    const greeting = name.toLowerCase() === 'team' ? `Hi ${r.clinic_name} team` : `Hi ${name}`;
    const hook1 = (r.hook_1 || `serves ${r.primary_city}`).toLowerCase().replace(/\.$/, '');
    const hook2 = (r.hook_2 || 'has no visible live chat for after-hours questions').toLowerCase().replace(/\.$/, '');
    const subject = `Quick question about ${r.clinic_name}'s after-hours consult requests`;
    const email_body = `${greeting} — I came across ${r.clinic_name} (${r.primary_city}, ${r.state}) and noticed ${hook1}. I also saw ${hook2}.

I built a simple MedspaDesk demo for independent med spas: it answers FAQs, captures booking requests (name, phone, service, preferred time), alerts your team, and tracks after-hours leads and recovered revenue. Your team still confirms the final slot — there's no fake auto-booking or calendar promise.

If useful, I can configure a ${r.clinic_name} version with your services, hours and booking link in about 10 minutes and send a 30-second preview. Demo: {{demo_url}}

Worth a look?

Adnan
MedspaDesk
moadnanmoayyub@gmail.com

Reply "stop" and I won't email again.`;
    add({ lead_id: r.lead_id, clinic_name: r.clinic_name, city: r.primary_city, state: r.state,
      email: e, website_url: r.website_url, evidence_url: r.website_url, owner_or_manager_name: name,
      subject, email_body, tier: r.tier || 'B', status: 'ready', verified_source: r.website_url,
      evidence: [r.hook_1, r.hook_2].filter(Boolean).join(' | ') });
  }
}
writeJson(path.join(STATE, 'master-queue.json'), master);

// Seed URLs for daily verified research (published clinic sites)
const seeds = [
  'https://austinmedspa.com/contact','https://westlakefreshaesthetics.com/','http://pielaesthetics.net/',
  'https://www.modernbeautyatx.com/','https://beautifuldaymedspa.com/','http://dangaesthetics.com/',
  'http://simpleradiancemedspa.com/','http://caliawellnessandaesthetics.com/contact',
  'http://jolietaestheticsmedspa.com/','https://www.loveaestheticswellness.com/','https://scottsdalemedspa.beauty/contact',
  'http://www.instituteofaesthetics.com/','https://skinsavvyscottsdale.com/','https://estheticsolutions.com/contact',
  'http://www.bluedivine.com/','https://vivamd.org/contact-vivamd','https://obnoxiousbeauty.com/',
  'https://ellemesmedspa.com/','https://ablessbeauty.com/contact-us','https://ecobelmedspa.com/',
  'https://www.vocimedspa.com/contact','https://www.skindulgencemedspa.com/contact','https://beautifycharlotte.com/',
  'https://medspaclt.com/','https://plumpedclt.com/','https://www.m2medicalspaandwellness.com/','https://ncaestheticphilosophy.com/',
  'https://rogmedspa.com/contact/','https://www.montrosemedspa.com/','https://www.refinedlineshouston.com/meet-the-team',
  'https://www.allaestheticstx.com/','https://www.secretvanitymedspa.com/','https://www.lushrx.com/',
  'https://www.xfactormdmedspa.com/','https://www.reforgems.com/about','https://swospa.com/contact-us/',
  'https://senseslaserandspa.com/contact/','https://elisummedspa.com/','https://oneseventymedspa.com/',
  'https://embermedicalspa.com/','https://genevamedspa.com/','https://www.therumiaesthetics.com/',
  'https://www.theelevareaesthetics.com/','https://www.lilymedspa.com/','https://www.sozamd.com/',
  'https://www.finetunemedspa.com/','https://www.novadermllc.com/','https://skinchicdallas.com/',
  'https://www.wellnessatthespa.com/','https://lakewoodmedspa.com/','https://www.hushmedspa.com/'
];
if (!fs.existsSync(path.join(STATE, 'research-seeds.json'))) writeJson(path.join(STATE, 'research-seeds.json'), [...new Set(seeds)]);

console.log(JSON.stringify({ stateLog: stateLog.length, suppression: stateSupp.length, masterQueue: master.length, seeds: [...new Set(seeds)].length }, null, 2));
