#!/usr/bin/env node
/** Build owner-first call list from verified public phone numbers only. */
import fs from 'fs';

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (quoted) {
      if (c === '"' && n === '"') { field += '"'; i++; continue; }
      if (c === '"') { quoted = false; continue; }
      field += c; continue;
    }
    if (c === '"') { quoted = true; continue; }
    if (c === ',') { row.push(field); field = ''; continue; }
    if (c === '\n' || c === '\r') {
      if (c === '\r' && n === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = []; continue;
    }
    field += c;
  }
  row.push(field);
  if (row.some(x => x !== '')) rows.push(row);
  const header = rows.shift() || [];
  return rows.map(r => Object.fromEntries(header.map((h, i) => [h, r[i] || ''])));
}

const log = JSON.parse(fs.readFileSync('data/outreach-log.json', 'utf8'));
const sent = new Set(log.filter(x => x.status === 'sent').map(x => x.lead_id));
const supp = new Set(JSON.parse(fs.readFileSync('data/outreach-suppression.json', 'utf8')).map(x => (x.email || '').toLowerCase()));
const rows = ['miami-master-leads.csv', 'dallas-verified-leads.csv', 'houston-verified-leads.csv']
  .flatMap(f => parseCsv(fs.readFileSync('scripts/outreach/' + f, 'utf8')).map(r => ({ ...r, _f: f })));

const norm = s => (s || '').replace(/[^\d+]/g, '');
const good = rows.filter(r => {
  const phone = norm(r.main_phone);
  const ownerEmail = (r.owner_or_manager_email || r.front_desk_email || '').toLowerCase();
  return phone.length >= 10 && !supp.has(ownerEmail);
});
good.sort((a, b) => {
  const ownerA = a.owner_or_manager_name && !/unknown|team/i.test(a.owner_or_manager_name) ? 1 : 0;
  const ownerB = b.owner_or_manager_name && !/unknown|team/i.test(b.owner_or_manager_name) ? 1 : 0;
  return ownerB - ownerA || (Number(b.score) || 0) - (Number(a.score) || 0);
});
const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const callScript = `Hi, this is Adnan with MedspaDesk — I know you're busy, 20 seconds? I noticed [HOOK] on your site and built a small after-hours helper that captures booking requests when your front desk is closed, then alerts your team. You still confirm every slot. I'm offering a free 30-day setup to show what it catches — would Tuesday be a bad time to send a 30-second preview?`;
const head = ['lead_id', 'clinic_name', 'city', 'state', 'phone', 'textable_number', 'owner_or_manager_name', 'email', 'score', 'hook_1', 'call_script'];
const out = [head.join(','), ...good.slice(0, 25).map(r => {
  const hook = (r.hook_1 || `your ${r.primary_city} med spa's after-hours contact options`).slice(0, 110).replace(/[.\s]+$/, '');
  const vals = head.map(h => {
    if (h === 'call_script') return callScript.replace('[HOOK]', hook);
    if (h === 'city') return r.primary_city;
    if (h === 'phone') return r.main_phone;
    if (h === 'email') return r.owner_or_manager_email || r.front_desk_email;
    return r[h] || '';
  });
  return vals.map(esc).join(',');
})].join('\n') + '\n';
fs.writeFileSync('scripts/outreach/call-list.csv', out);
console.log('total rows=' + rows.length + ' withPhone=' + good.length + ' ownerNamed=' + good.filter(r => r.owner_or_manager_name && !/unknown|team/i.test(r.owner_or_manager_name)).length);
console.log(good.slice(0, 12).map(r => `${r.lead_id} ${r.clinic_name} (${r.primary_city}) ${r.main_phone} | ${r.owner_or_manager_name} | ${r.owner_or_manager_email || r.front_desk_email}`).join('\n'));
