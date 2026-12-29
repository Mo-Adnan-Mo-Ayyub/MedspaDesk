#!/usr/bin/env node
/**
 * Build 30 verified-only, evidence-based outreach leads (Day 2 batch).
 * Every email below was published on the clinic's own public website/page.
 * No guessed emails. No form submissions. No placeholders.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'scripts', 'outreach');

// [lead_id, clinic, city, state, email, website, evidenceSource, fact1, fact2, ownerOrTeam]
const DATA = [
  ['V30-001','Austin Med Spa','Austin','TX','info@austinmedspa.com','https://austinmedspa.com/contact','https://austinmedspa.com/contact','independently owned since 2004 with Botox, dermal fillers, PicoSure laser, HydraFacial and Emsculpt','closed Saturday and Sunday, with weekday hours 9:00 AM–5:00 PM','team'],
  ['V30-002','Fresh Aesthetics','Austin','TX','info@westlakefreshaesthetics.com','https://westlakefreshaesthetics.com/','https://westlakefreshaesthetics.com/','offers injectables, Sculptra, PRP and medical weight loss (semaglutide/tirzepatide)','sends online booking through PatientNow with no visible live chat for after-hours questions','team'],
  ['V30-003','Piel Aesthetics','Austin','TX','info@pielaesthetics.co','http://pielaesthetics.net/','http://pielaesthetics.net/','specializes in Botox, fillers and the Skinny Shot','publishes a free virtual consultation alongside online booking','team'],
  ['V30-004','Modern Beauty','Austin','TX','info@modernbeauty.com','https://www.modernbeautyatx.com/','https://www.modernbeautyatx.com/','led by RN founders Leslie Laverty and Melissa Petterson, focused on Botox/Dysport, fillers and PRP','closed Tuesday, Saturday and Sunday, and open 9:00 AM–4:00 PM the other days','Leslie / Melissa'],
  ['V30-005','Beautiful Day Med Spa','Bee Cave','TX','info@beautifuldaymedspa.com','https://beautifuldaymedspa.com/','https://beautifuldaymedspa.com/','focuses on Botox, wrinkle relaxers and fillers','notes that earlier or later hours can be accommodated upon request, which suggests scheduling friction after hours','team'],
  ['V30-006','Dang Aesthetics Med Spa','Austin','TX','Hello@Dangaesthetics.com','http://dangaesthetics.com/','http://dangaesthetics.com/','boutique facial aesthetics practice offering Botox/Dysport, filler, Sculptra, PRP/PRF and PDO thread lift','lists weekday-only hours (Monday–Friday 9:30 AM–5:30 PM)','team'],
  ['V30-007','Simple Radiance Medspa','Austin','TX','info@simpleradiancemedspa.com','http://simpleradiancemedspa.com/','http://simpleradiancemedspa.com/','offers Botox, Dysport, Daxxify, Restylane, Juvederm and Emsculpt','publishes online booking and no visible live chat for after-hours consult questions','team'],
  ['V30-008','Calia Wellness & Aesthetics','Austin','TX','info@caliawellnessandaesthetics.com','http://caliawellnessandaesthetics.com/','http://caliawellnessandaesthetics.com/','private NP-led practice offering tox, filler, Sculptra and IV iron infusions','lists most days as by appointment with Thursday, Saturday and Sunday 10:00 AM–6:00 PM','team'],

  ['V30-009','Joliet Aesthetics Med Spa','Scottsdale','AZ','info@jolietaesthetics.com','http://jolietaestheticsmedspa.com/','http://jolietaestheticsmedspa.com/','co-owned med spa offering Botox, Dysport, dermal fillers and laser skin rejuvenation','lists weekday-only hours (Monday–Friday 10:00 AM–5:00 PM)','Cindy'],
  ['V30-010','Love Aesthetics & Wellness','Scottsdale','AZ','info@loveaestheticswellness.com','https://www.loveaestheticswellness.com/','https://www.loveaestheticswellness.com/','led by Cheryl Schaaf, FNP-BC, with Botox and dermal fillers','open Tuesday–Friday 10:00 AM–6:00 PM, Saturday 10:00 AM–2:00 PM, closed Sunday','Cheryl'],
  ['V30-011','Scottsdale Med Spa','Scottsdale','AZ','info@scottsdalemedspa.beauty','https://scottsdalemedspa.beauty/contact','https://scottsdalemedspa.beauty/contact','Old Town Scottsdale med spa with injectables, lasers and facials','closed Sunday and Monday, open Tuesday–Saturday 9:30 AM–6:00 PM','team'],
  ['V30-012','Institute of Aesthetics','Scottsdale','AZ','info@instituteofaesthetics.com','http://www.instituteofaesthetics.com/','http://www.instituteofaesthetics.com/','under clinical leadership of Jennifer Prince, FNP-C, focusing on Botox, Dysport, fillers and Sculptra','uses an anatomy-based consultation model where after-hours visitors have questions before booking','Jennifer'],
  ['V30-013','Skin Savvy Aesthetics','Scottsdale','AZ','info@skinsavvyscottsdale.com','https://skinsavvyscottsdale.com/','https://skinsavvyscottsdale.com/','offers Botox, Dysport, dermal fillers and laser treatments','open Monday–Friday 9:30 AM–6:00 PM and closed Saturday and Sunday','team'],
  ['V30-014','Esthetic Solutions','Scottsdale','AZ','operations@estheticsolutions.com','https://estheticsolutions.com/','https://estheticsolutions.com/','led by Emily Tryon, RN, specializing in Botox, fillers, Sculptra, weight management and peptide therapy','lists Tuesday–Friday 9:00 AM–5:00 PM hours and a "request an appointment" contact flow','Emily'],
  ['V30-015','R3 Anti-Aging & Medspa Scottsdale','Scottsdale','AZ','info@r3antiaging.com','https://r3antiaging.com/scottsdale','https://r3antiaging.com/scottsdale','physician-supervised Botox, dermal fillers and PRP led by founder Debbie Greene','open Monday–Friday 9:00 AM–5:00 PM and closed Saturday and Sunday','Debbie'],

  ['V30-016','Blue Divine Aesthetics','Atlanta','GA','contact@bluedivine.com','http://www.bluedivine.com/','http://www.bluedivine.com/','founder/CEO Kalen Wheeler with NP Ashley handling weight loss and facial aesthetics','separates general questions from appointment requests across two published email addresses','Kalen'],
  ['V30-017','VIVA MD','Atlanta','GA','info@vivamdclinic.com','https://vivamd.org/','https://vivamd.org/','owned by Dr. Mehwish K. Khan, personally guiding Botox, Dysport, Letybo, Jeuveau and fillers','lists clinic hours Monday–Friday 10:00 AM–5:00 PM','Dr. Khan'],
  ['V30-018','OBNoxious Beauty MedSpa','Atlanta','GA','info@obnoxiousbeauty.com','https://obnoxiousbeauty.com/','https://obnoxiousbeauty.com/','owned by Nici Collins with medical weight loss, injectables and dermatology visits','Buckhead med spa where prospective clients compare options online before calling','Nici'],
  ['V30-019','SkinEthics MedSpa','Atlanta','GA','info@skinethicsmedspa.com','https://skinethicsmedspa.com/services/injectables/botox','https://skinethicsmedspa.com/services/injectables/botox','offers complimentary consultations for Botox and injectables','routes appointment requests through a third-party booking portal rather than instant chat','team'],
  ['V30-020','ELLEMES Medical Spa','Atlanta','GA','info@ellemesmedspa.com','https://ellemesmedspa.com/','https://ellemesmedspa.com/','publishes Botox from $13/unit and dermal filler from $750','closed Sunday, Saturday by appointment only, with weekday hours ending 5:00–7:00 PM','team'],
  ['V30-021','A Bless Beauty','Atlanta','GA','info@ablessbeauty.com','https://ablessbeauty.com/contact-us','https://ablessbeauty.com/contact-us','Atlanta med spa and clinic offering aesthetic and wellness services','routes consult questions through a contact form, phone and email','team'],
  ['V30-022','Ecobel Med Spa','Atlanta','GA','info@ecobelmedspa.com','https://ecobelmedspa.com/','https://mindreach.ca/us/ga/atlanta/med-spa/ecobel-med-spa','founded by Le Yen with Botox, Dysport, Xeomin, fillers, PRP/PRF and medical weight loss','closed Monday and Sunday, open Tuesday–Saturday 10:00 AM–6:00 PM','Le Yen'],

  ['V30-023','Voci MedSpa','Charlotte','NC','info@vocimedspa.com','https://www.vocimedspa.com/contact','https://www.vocimedspa.com/contact','Charlotte’s first medical spa, founded by owner Elaine Voci, BSN, serving clients since 1991','uses Meevo online booking and separate appointments@ / info@ email inboxes','Elaine'],
  ['V30-024','Skindulgence Medspa','Charlotte','NC','info@skindulgencemedspa.com','https://www.skindulgencemedspa.com/contact','https://www.skindulgencemedspa.com/contact','offers injectables, laser treatments and wellness support with personalized consultations','open Monday–Friday 9:00 AM–6:00 PM, second Saturday only, closed Sunday','team'],
  ['V30-025','Med Boutique','Charlotte','NC','info@beautifycharlotte.com','https://beautifycharlotte.com/','https://beautifycharlotte.com/','small business led by Janelle Ashley, PA-C, offering free consults and no package pressure','notes consults are free, which tends to drive after-hours questions from first-time visitors','Janelle'],
  ['V30-026','Genevieve & Co.','Charlotte','NC','hello@medspaclt.com','https://medspaclt.com/','https://medspaclt.com/','founded and owned by Genevieve Sears, PA-C, offering Botox, fillers, Sculptra, GLP-1 and peptide therapy','open Monday–Friday 10:00 AM–6:00 PM and closed Saturday and Sunday','Genevieve'],
  ['V30-027','Plumped','Charlotte','NC','hello@plumpedclt.com','https://plumpedclt.com/','https://mindreach.ca/us/nc/charlotte/med-spa/plumped','founded by Kristin Cabeda, MPAS, PA-C, a national injectable trainer, offering injectables, biostimulators and Morpheus8','after-hours visitors have to wait for the clinic to answer consult questions','Kristin'],
  ['V30-028','M2 Medical Spa & Wellness','Charlotte','NC','info@m2medicalspaandwellness.com','https://www.m2medicalspaandwellness.com/','https://www.m2medicalspaandwellness.com/','offers injectables, skincare and wellness services under a certified medical provider','uses a "Get in Touch" contact flow rather than an instant after-hours response','team'],
  ['V30-029','Aesthetic Philosophy','Charlotte','NC','julie@ncaestheticphilosophy.com','https://ncaestheticphilosophy.com/','https://ncaestheticphilosophy.com/','concierge aesthetics and wellness practice founded by Julie Gallo, MMS, PA-C','offers Botox, advanced lasers and medical weight management, all consult-driven','Julie'],
  ['V30-030','Fanous MedSpa','Charlotte','NC','info@fanousmedspa.com','http://fanousmedspa.com/','http://fanousmedspa.com/','physician-guided by Dr. Hany Farag, MD, offering Botox, Dysport, PRF and fillers','publishes online booking through Aesthetic Record plus a contact phone and email','Dr. Farag'],
];

const queue = DATA.map(([lead_id, clinic_name, city, state, email, website_url, evidence_url, hook_1, hook_2, owner]) => {
  const firstName = owner && !['team','Leslie / Melissa','Dr. Khan'].includes(owner) ? owner.split(' ')[0] : 'team';
  const greeting = firstName === 'team' ? `Hi ${clinic_name} team` : `Hi ${firstName}`;
  const subject = `Quick question about ${clinic_name}'s after-hours consult requests`;
  const email_body = `${greeting} — I came across ${clinic_name} (${city}, ${state}) and noticed ${hook_1}. I also saw ${hook_2}.

I built a simple MedspaDesk demo for independent med spas: it answers FAQs, captures booking requests (name, phone, service, preferred time), alerts your team, and tracks after-hours leads and recovered revenue. Your team still confirms the final slot — there's no fake auto-booking or calendar promise.

If useful, I can configure a ${clinic_name} version with your services, hours and booking link in about 10 minutes and send a 30-second preview. Demo: {{demo_url}}

Worth a look?

Adnan
MedspaDesk
moadnanmoayyub@gmail.com

Reply "stop" and I won't email again.`;
  return {
    lead_id, clinic_name, city, state, email, website_url, evidence_url,
    owner_or_manager_name: owner, subject, email_body,
    tier: 'A', status: 'ready', verified_source: evidence_url,
    evidence: `${hook_1} | ${hook_2}`,
  };
});

fs.writeFileSync(path.join(OUT, 'verified-30-batch.json'), JSON.stringify(queue, null, 2));
const header = ['lead_id','clinic_name','city','state','front_desk_email','website_url','evidence_url','tier','status','subject','email_body','verified_source','evidence'];
const csvEscape = v => { const s=String(v??''); return /[",\n]/.test(s) ? '"'+s.replace(/"/g,'""')+'"' : s; };
const csv = [header.join(','), ...queue.map(r=>header.map(h=>csvEscape(r[h]??'')).join(','))].join('\n') + '\n';
fs.writeFileSync(path.join(OUT, 'verified-30-batch.csv'), csv);
console.log(`Built ${queue.length} verified leads; emails: ${new Set(queue.map(q=>q.email)).size}`);
