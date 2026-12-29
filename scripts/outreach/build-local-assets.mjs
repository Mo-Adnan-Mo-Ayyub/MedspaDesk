import fs from 'fs';
import path from 'path';

const root = process.cwd();
const outDir = path.join(root, 'scripts', 'outreach');
const masterUrl = 'https://base44.app/api/apps/6b2e805c36e7dc8927c004a0/files/mp/public/6b2e805c36e7dc8927c004a0/d224ab6e8941e9234e0ad659f3214906_medspadesk_leads_miami_2026-12-26.csv';

function csvEscape(v) {
  const s = String(v ?? '');
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}
function toCsv(rows, cols) {
  const head = cols.join(',');
  const body = rows.map(r => cols.map(c => csvEscape(r[c] ?? '')).join(',')).join('\n');
  return head + '\n' + body + '\n';
}
function parseCsv(text) {
  // Minimal CSV parser for this known-safe sheet (handles quotes).
  const rows = [];
  let row = []; let cur = ''; let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]; const next = text[i+1];
    if (inQ) {
      if (ch === '"' && next === '"') { cur += '"'; i++; continue; }
      if (ch === '"') { inQ = false; continue; }
      cur += ch; continue;
    }
    if (ch === '"') { inQ = true; continue; }
    if (ch === ',') { row.push(cur); cur=''; continue; }
    if (ch === '\n') { row.push(cur.replace(/\r$/, '')); rows.push(row); row=[]; cur=''; continue; }
    if (ch === '\r') continue;
    cur += ch;
  }
  if (cur.length || row.length) { row.push(cur.replace(/\r$/, '')); rows.push(row); }
  const [header, ...rest] = rows.filter(r => r.some(c => c !== ''));
  return rest.map(r => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

const res = await fetch(masterUrl);
if (!res.ok) throw new Error(`Download failed: ${res.status}`);
const masterText = await res.text();
fs.writeFileSync(path.join(outDir, 'miami-master-leads.csv'), masterText);
const master = parseCsv(masterText);
const byId = new Map(master.map(r => [r.lead_id, r]));

const queue = JSON.parse(fs.readFileSync(path.join(outDir, 'miami-queue.json'), 'utf8'));

const emailCols = ['send_order','lead_id','clinic_name','city','to_email','owner_or_manager_name','subject','status','send_window_et','demo_url','email_body','personalization_evidence','instagram_url','instagram_handle','best_contact_channel','notes'];
const emailRows = [
  { send_order: 1, lead_id:'MS-007', send_window_et:'Mon 9:00 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 2, lead_id:'MS-002', send_window_et:'Mon 9:12 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 3, lead_id:'MS-018', send_window_et:'Mon 9:24 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 4, lead_id:'MS-016', send_window_et:'Mon 9:36 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 5, lead_id:'MS-013', send_window_et:'Mon 9:48 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 6, lead_id:'MS-010', send_window_et:'Mon 10:00 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 7, lead_id:'MS-014', send_window_et:'Mon 10:12 AM ET', status:'ready_after_test_confirmation' },
  { send_order: 8, lead_id:'MS-001', send_window_et:'Tue batch (TBD)', status:'queued_next' },
  { send_order: 9, lead_id:'MS-003', send_window_et:'Tue batch (TBD)', status:'queued_next' },
  { send_order: 10, lead_id:'MS-004', send_window_et:'Tue batch (TBD)', status:'queued_next' },
  { send_order: 11, lead_id:'MS-008', send_window_et:'Tue batch (TBD)', status:'queued_next' },
  { send_order: 12, lead_id:'MS-011', send_window_et:'Tue batch (TBD)', status:'queued_next' },
].map(r => {
  const q = queue.find(x => x.lead_id === r.lead_id) || {};
  const m = byId.get(r.lead_id) || {};
  return {
    ...r,
    clinic_name: q.clinic_name || m.clinic_name,
    city: q.city || m.primary_city,
    to_email: q.email || m.front_desk_email || m.owner_or_manager_email,
    owner_or_manager_name: q.owner_or_manager_name || m.owner_or_manager_name,
    subject: q.subject,
    demo_url: 'https://medspa-desk.vercel.app/',
    email_body: q.email_body,
    personalization_evidence: [m.hook_1,m.hook_2,m.hook_3].filter(Boolean).join(' | '),
    instagram_url: m.instagram_url,
    instagram_handle: m.instagram_handle,
    best_contact_channel: m.best_contact_channel,
    notes: m.notes,
  };
});
fs.writeFileSync(path.join(outDir, 'miami-email-outreach.csv'), toCsv(emailRows, emailCols));

const igRows = [
  { send_order:1, lead_id:'MS-006', clinic_name:'MDW Aesthetics Miami', city:'Miami', send_window_et:'Mon 9:25 AM ET', instagram_url:'https://www.instagram.com/mdwaestheticsmiami/', instagram_handle:'@mdwaestheticsmiami', profile_link:'https://www.instagram.com/mdwaestheticsmiami/', dm_text:"Hi MDW Aesthetics team — impressive 518 reviews and 5.0 rating. I noticed the site focuses on treatments but I couldn’t find a live chat/instant booking flow for after-hours consult questions. I built a simple after-hours booking-request assistant demo for med spas (captures name/phone/service/time, alerts your team; your team confirms the final slot). Want a MDW-specific 30-second preview? Demo: https://medspa-desk.vercel.app/", status:'manual_send', notes:'No published email. DM primary.' },
  { send_order:2, lead_id:'MS-009', clinic_name:'Din Style Aesthetics', city:'Miami', send_window_et:'Mon 10:40 AM ET', instagram_url:'https://www.instagram.com/dinstylemiami/', instagram_handle:'@dinstylemiami', profile_link:'https://www.instagram.com/dinstylemiami/', dm_text:"Hi Din Style team — loved your Miami/South Miami presence (239 reviews). I noticed the site doesn’t show a live chat/booking engine for after-hours questions. I built a simple booking-request assistant demo for med spas that captures consult requests and alerts your team (no fake auto-booking; your team confirms). Want a Din Style-specific preview? Demo: https://medspa-desk.vercel.app/", status:'manual_send', notes:'No published email. Spanish-first audience; keep message simple.' },
  { send_order:3, lead_id:'MS-020', clinic_name:'ProMD Health Miami', city:'Miami', send_window_et:'Mon 10:52 AM ET', instagram_url:'https://www.instagram.com/promdmiami/', instagram_handle:'@promdmiami', profile_link:'https://www.instagram.com/promdmiami/', dm_text:"Hi ProMD Health Miami team — noticed your injector-led services and active IG presence. I also saw the website consult form is pretty long (18 fields), which can lose after-hours visitors. I built a simple booking-request assistant demo for med spas (quick capture + team alert, no fake auto-booking). Want a ProMD-specific 30-second preview? Demo: https://medspa-desk.vercel.app/", status:'manual_send', notes:'No published email. DM primary.' },
  { send_order:4, lead_id:'MS-012', clinic_name:'My Derma Clinic Med Spa', city:'Miami', send_window_et:'Tue batch (TBD)', instagram_url:'https://www.instagram.com/mydermaclinic.medspa/', instagram_handle:'@mydermaclinic.medspa', profile_link:'https://www.instagram.com/mydermaclinic.medspa/', dm_text:"Hi My Derma Clinic team — noticed your Hialeah med-spa services and active Instagram. I didn’t see a live chat/instant after-hours booking flow on the site. I built a simple booking-request assistant demo for med spas (captures name/phone/service/time + alerts your team; your team confirms). Want a My Derma Clinic-specific preview? Demo: https://medspa-desk.vercel.app/", status:'queued_next_dm', notes:'No published email. IG/form channel.' },
  { send_order:5, lead_id:'MS-019', clinic_name:'South Florida Face and Body Med Spa', city:'Miami/Kendall', send_window_et:'Tue batch (TBD)', instagram_url:'https://www.instagram.com/southfloridafaceandbody/', instagram_handle:'@southfloridafaceandbody', profile_link:'https://www.instagram.com/southfloridafaceandbody/', dm_text:"Hi South Florida Face and Body team — noticed your Kendall/Sunset/Coral Gables locations and injectable focus. I didn’t see a live after-hours chat on the site. I built a simple booking-request assistant demo for med spas (captures consult requests + alerts your team). Want a location-specific preview? Demo: https://medspa-desk.vercel.app/", status:'queued_next_dm', notes:'No published email. DM primary.' },
  { send_order:6, lead_id:'MS-023', clinic_name:'Las Olas Med Spa (Top Aesthetics)', city:'Fort Lauderdale', send_window_et:'Tue batch (TBD)', instagram_url:'https://www.instagram.com/lasolasmedspa/', instagram_handle:'@lasolasmedspa', profile_link:'https://www.instagram.com/lasolasmedspa/', dm_text:"Hi Las Olas Med Spa team — noticed the surgeon-led services and Mindbody booking, but no live chat for after-hours consult questions. I built a simple booking-request assistant demo for med spas (captures name/phone/service/time, alerts your team; your team confirms). Want a Las Olas-specific preview? Demo: https://medspa-desk.vercel.app/", status:'queued_next_dm', notes:'No public email found. DM/contact-form.' },
];
const igCols = ['send_order','lead_id','clinic_name','city','send_window_et','instagram_handle','profile_link','dm_text','status','notes','instagram_url'];
fs.writeFileSync(path.join(outDir, 'miami-instagram-dms.csv'), toCsv(igRows, igCols));

const md = `# Miami Outreach Pack (Local)

Generated: ${new Date().toISOString()}

## Status
- Brevo API test: SENT (messageId logged in data/outreach-log.json)
- Sender: ${process.env.BREVO_SENDER_NAME || 'Adnan | MedspaDesk'} <${process.env.BREVO_SENDER_EMAIL || 'moadnanmoayyub@gmail.com'}>
- Demo link used: https://medspa-desk.vercel.app/
- Rule: quality-first, personalized, no mass blast, no fake claims (booking *requests* only; clinic confirms).

## Monday Email Batch (after you confirm test landed)
| Order | Time (ET) | Lead | Clinic | Email | Subject |
|---:|---|---|---|---|---|
${emailRows.filter(r=>String(r.send_order) <= 7).map(r=>`| ${r.send_order} | ${r.send_window_et} | ${r.lead_id} | ${r.clinic_name} | ${r.to_email} | ${r.subject} |`).join('\n')}

## Instagram DMs (manual send by you)
| Order | Time (ET) | Lead | Clinic | Handle | Profile link |
|---:|---|---|---|---|---|
${igRows.filter(r=>r.send_order<=3).map(r=>`| ${r.send_order} | ${r.send_window_et} | ${r.lead_id} | ${r.clinic_name} | ${r.instagram_handle} | ${r.profile_link} |`).join('\n')}

### DM Copy (copy/paste)

#### MS-006 MDW Aesthetics Miami (${igRows[0].profile_link})
${igRows[0].dm_text}

#### MS-009 Din Style Aesthetics (${igRows[1].profile_link})
${igRows[1].dm_text}

#### MS-020 ProMD Health Miami (${igRows[2].profile_link})
${igRows[2].dm_text}

## Next queued (after Day 1 is clean)
- Emails: MS-001 Deluxe Med Spa Beauty, MS-003 Bella Vida Aesthetics & Wellness, MS-004 LUX MedSpa Brickell, MS-008 Novaskin Med Spa & Laser Center, MS-011 Alicia Med Spa
- DMs: MS-012 My Derma Clinic Med Spa, MS-019 South Florida Face and Body Med Spa, MS-023 Las Olas Med Spa

## Files
- scripts/outreach/miami-master-leads.csv (full 25-lead master sheet)
- scripts/outreach/miami-email-outreach.csv (send-ready email sheet)
- scripts/outreach/miami-instagram-dms.csv (DM sheet with profile links + copy)
- scripts/outreach/miami-queue.json (machine-readable queue used by sender)
- scripts/outreach/brevo-send.mjs (Brevo sender/log tool)
`;
fs.writeFileSync(path.join(outDir, 'miami-outreach-pack.md'), md);

console.log(JSON.stringify({ masterRows: master.length, queueRows: queue.length, emailRows: emailRows.length, igRows: igRows.length }, null, 2));
