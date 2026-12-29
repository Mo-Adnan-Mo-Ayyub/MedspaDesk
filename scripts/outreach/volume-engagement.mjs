#!/usr/bin/env node
/**
 * Volume-test engagement report + verified-leads promotion.
 *
 * Pulls Brevo SMTP events, joins to sent leads by email/messageId, and writes:
 *   scripts/outreach/engaged-300.csv  (opened/loadedByProxy/clicked leads, prioritized)
 *   scripts/outreach/engaged-300.json (full metrics + engaged rows)
 * Auto-suppresses soft/hard bounces and spam reports in both suppression files.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const STATE = path.join(ROOT, 'scripts', 'outreach', 'state');
const LOG = path.join(ROOT, 'data', 'outreach-log.json');
const SUPP_LOCAL = path.join(ROOT, 'data', 'outreach-suppression.json');
const SUPP_STATE = path.join(STATE, 'outreach-suppression.json');
const VOLUME = path.join(ROOT, 'scripts', 'outreach', 'volume-verified.json');
const OUT_CSV = path.join(ROOT, 'scripts', 'outreach', 'engaged-300.csv');
const OUT_JSON = path.join(ROOT, 'scripts', 'outreach', 'engaged-300.json');

function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return f; } }
function writeJson(p, v) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
}
function norm(e) { return (e || '').toLowerCase().trim(); }
const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

async function main() {
  const env = fs.readFileSync(path.join(ROOT, '.env.local'), 'utf8');
  const key = (env.match(/^BREVO_API_KEY=(.*)$/m) || [])[1]?.trim();
  if (!key) throw new Error('BREVO_API_KEY missing');
  const startDate = '2026-12-25';
  const today = new Date().toISOString().slice(0, 10);
  const events = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const r = await fetch(`https://api.brevo.com/v3/smtp/statistics/events?startDate=${startDate}&endDate=${today}&limit=100&offset=${offset}`,
      { headers: { 'api-key': key, accept: 'application/json' } });
    if (!r.ok) throw new Error(`Brevo ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const d = await r.json();
    const batch = d.events || [];
    events.push(...batch);
    if (batch.length < 100) break;
  }

  const log = [...readJson(LOG, []), ...readJson(path.join(STATE, 'outreach-log.json'), [])];
  const leads = readJson(VOLUME, []);
  const byEmail = new Map();
  for (const l of leads) byEmail.set(norm(l.email), l);
  for (const l of log) if (l.to && !byEmail.has(norm(l.to))) byEmail.set(norm(l.to), {
    lead_id: l.lead_id, clinic_name: l.clinic_name, email: norm(l.to), city: l.city || '', state: l.state || ''
  });
  const volumeEmails = new Set(log.filter(l => l.template === 'volume300' && l.status === 'sent').map(l => norm(l.to)));

  const byEvent = {};
  const engaged = new Map(); // email -> { opened, loadedByProxy, clicked, firstAt, lastAt }
  const bounced = new Set();
  for (const e of events) {
    byEvent[e.event] = (byEvent[e.event] || 0) + 1;
    const em = norm(e.email);
    if (!em || !volumeEmails.has(em)) continue;
    if (e.event === 'opened' || e.event === 'loadedByProxy' || e.event === 'clicked' || e.event === 'uniqueClicked') {
      const cur = engaged.get(em) || { email: em, opened: false, proxy: false, clicked: false, firstAt: e.date || '', lastAt: '' };
      if (e.event === 'opened') cur.opened = true;
      if (e.event === 'loadedByProxy') cur.proxy = true;
      if (e.event === 'clicked' || e.event === 'uniqueClicked') cur.clicked = true;
      if (!cur.firstAt || (e.date && e.date < cur.firstAt)) cur.firstAt = e.date;
      if (e.date && e.date > cur.lastAt) cur.lastAt = e.date;
      engaged.set(em, cur);
    }
    if (['hardBounce', 'softBounce', 'spam', 'blocked', 'invalid'].includes(e.event)) bounced.add(em);
  }

  // Auto-suppress bounces/spam reports in both suppression files
  const suppressionAdded = [];
  if (bounced.size) {
    for (const [p] of [[SUPP_LOCAL], [SUPP_STATE]]) {
      const s = readJson(p, []);
      const have = new Set(s.map(x => norm(x.email)));
      for (const em of bounced) {
        if (!have.has(em)) { s.push({ email: em, reason: 'Brevo bounce/spam event', at: new Date().toISOString() }); have.add(em); suppressionAdded.push(em); }
      }
      writeJson(p, s);
    }
  }

  const supp = new Set([...readJson(SUPP_LOCAL, []), ...readJson(SUPP_STATE, [])].map(x => norm(x.email)));
  const rows = [...engaged.values()]
    .filter(r => !supp.has(r.email))
    .map(r => {
      const l = byEmail.get(r.email) || {};
      return {
        lead_id: l.lead_id || '', clinic_name: l.display_name || l.clinic_name || '', email: r.email,
        city: l.city || '', state: l.state || '', phone: l.phone || '',
        website_url: l.website_url || '', evidence_url: l.evidence_url || l.verified_source || '',
        opened: r.opened ? 'yes' : '', proxy_open: r.proxy ? 'yes' : '', clicked: r.clicked ? 'yes' : '',
        first_event_at: r.firstAt, last_event_at: r.lastAt,
        priority: r.clicked ? 1 : r.opened ? 2 : 3
      };
    })
    .sort((a, b) => a.priority - b.priority || (a.last_event_at < b.last_event_at ? 1 : -1));

  const head = ['lead_id','clinic_name','email','city','state','phone','website_url','evidence_url','opened','proxy_open','clicked','first_event_at','last_event_at','priority'];
  fs.writeFileSync(OUT_CSV, [head.join(','), ...rows.map(r => head.map(h => esc(r[h])).join(','))].join('\n') + '\n');

  const volumeEvents = {};
  for (const e of events) if (volumeEmails.has(norm(e.email))) volumeEvents[e.event] = (volumeEvents[e.event] || 0) + 1;
  const summary = {
    generatedAt: new Date().toISOString(),
    totalSentInVolume300: volumeEmails.size,
    eventsAll: byEvent,
    eventsVolume300: volumeEvents,
    uniqueEngaged: rows.length,
    clicked: rows.filter(r => r.clicked === 'yes').length,
    opened: rows.filter(r => r.opened === 'yes' || r.proxy_open === 'yes').length,
    bouncesSuppressed: [...bounced],
    suppressionAdded: [...new Set(suppressionAdded)],
    engaged: rows
  };
  writeJson(OUT_JSON, summary);
  console.log(JSON.stringify({ ...summary, engaged: rows.length }, null, 2));
  console.log(rows.slice(0, 20).map(r => `${r.priority} | ${r.lead_id} | ${r.clinic_name} | ${r.email} | ${r.city} | click=${r.clicked} open=${r.opened} proxy=${r.proxy_open}`).join('\n'));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
