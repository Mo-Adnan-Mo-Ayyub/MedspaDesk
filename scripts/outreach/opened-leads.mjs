#!/usr/bin/env node
/** Prioritized call sheet: verified clinics that opened our email (warm interest signal). */
import fs from 'fs';
const env = fs.readFileSync('.env.local', 'utf8');
const key = (env.match(/^BREVO_API_KEY=(.*)$/m) || [])[1]?.trim();
const today = new Date().toISOString().slice(0, 10);
const events = [];
for (let offset = 0; offset < 500; offset += 100) {
  const r = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?startDate=2026-12-25&endDate=${today}&limit=100&offset=${offset}`,
    { headers: { 'api-key': key, accept: 'application/json' } });
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0,200)}`);
  const d = await r.json();
  events.push(...(d.events || []));
  if ((d.events || []).length < 100) break;
}
const opened = new Set();
const clicked = new Set();
for (const e of events) {
  const em = (e.email || '').toLowerCase();
  if (e.event === 'opened' || e.event === 'loadedByProxy') opened.add(em);
  if (e.event === 'clicked' || e.event === 'uniqueClicked') clicked.add(em);
}
function parseCsv(text) {
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], n = text[i + 1];
    if (q) { if (c === '"' && n === '"') { field += '"'; i++; continue; } if (c === '"') { q = false; continue; } field += c; continue; }
    if (c === '"') { q = true; continue; }
    if (c === ',') { row.push(field); field = ''; continue; }
    if (c === '\n' || c === '\r') { if (c === '\r' && n === '\n') i++; row.push(field); field = ''; if (row.some(x => x !== '')) rows.push(row); row = []; continue; }
    field += c;
  }
  row.push(field); if (row.some(x => x !== '')) rows.push(row);
  const h = rows.shift() || [];
  return rows.map(r => Object.fromEntries(h.map((k, i) => [k, r[i] || ''])));
}
const rows = ['miami-master-leads.csv', 'dallas-verified-leads.csv', 'houston-verified-leads.csv']
  .flatMap(f => parseCsv(fs.readFileSync('scripts/outreach/' + f, 'utf8')));
const byEmail = new Map();
for (const r of rows) for (const k of ['front_desk_email', 'owner_or_manager_email']) {
  const e = (r[k] || '').toLowerCase().trim();
  if (e && !byEmail.has(e)) byEmail.set(e, r);
}
const supp = new Set(JSON.parse(fs.readFileSync('data/outreach-suppression.json', 'utf8')).map(s => (s.email || '').toLowerCase()));
const matched = [...opened].map(email => ({ email, r: byEmail.get(email), clicked: clicked.has(email) }))
  .filter(x => !supp.has(x.email) && x.r && (x.r.main_phone || '').replace(/[^\d]/g, '').length >= 10);
matched.sort((a, b) => Number(b.clicked) - Number(a.clicked) || (Number(b.r.score) || 0) - (Number(a.r.score) || 0));
const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const head = ['email', 'lead_id', 'clinic_name', 'city', 'phone', 'owner_or_manager_name', 'score', 'hook_1', 'clicked'];
const out = [head.join(','), ...matched.map(x => head.map(h => {
  if (h === 'email') return x.email;
  if (h === 'clicked') return x.clicked ? 'yes' : '';
  return x.r[h] || '';
}).map(esc).join(','))].join('\n') + '\n';
fs.writeFileSync('scripts/outreach/warm-call-list.csv', out);
const byEvent = {};
for (const e of events) byEvent[e.event] = (byEvent[e.event] || 0) + 1;
console.log(JSON.stringify({ events: events.length, byEvent, opened: opened.size, matchedWithPhone: matched.length }, null, 2));
console.log(matched.slice(0, 15).map(x => `${x.email} | ${x.r.clinic_name} (${x.r.primary_city}) | ${x.r.main_phone} | ${x.r.owner_or_manager_name}`).join('\n'));
