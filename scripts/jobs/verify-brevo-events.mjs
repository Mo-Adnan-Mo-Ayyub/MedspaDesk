#!/usr/bin/env node
/**
 * Pull Brevo SMTP events for a date range + tag, and report which recipient
 * emails have a 'requests' or 'delivered' event. Used to verify whether
 * previously-marked 'void' sends actually landed (Brevo queues deliveries).
 *
 * Usage: node scripts/jobs/verify-brevo-events.mjs --tag volume300 --start 2026-12-30 --end 2026-12-31
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
function loadEnv() {
  const p = path.join(ROOT, '.env.local');
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
function arg(name, fallback = null) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return fallback;
  const v = process.argv[i + 1];
  return !v || v.startsWith('--') ? 'true' : v;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = e => (e || '').toLowerCase().trim();

async function main() {
  loadEnv();
  const tag = arg('tag', 'volume300');
  const start = arg('start', '2026-12-30');
  const end = arg('end', new Date().toISOString().slice(0, 10));
  const outFile = arg('out', '');
  const seen = new Map(); // email -> Set(events)
  const byEvent = {};
  let offset = 0, pages = 0;
  for (;;) {
    const url = `https://api.brevo.com/v3/smtp/statistics/events?startDate=${start}&endDate=${end}&limit=100&offset=${offset}&tags=${encodeURIComponent(tag)}`;
    let r;
    for (let attempt = 0; ; attempt++) {
      r = await fetch(url, { headers: { 'api-key': process.env.BREVO_API_KEY, accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
      if (r.status === 429 && attempt < 3) { console.log('429, waiting 20s...'); await sleep(20000); continue; }
      break;
    }
    if (!r.ok) { console.log(`events status ${r.status} at offset ${offset}: ${(await r.text()).slice(0, 200)}`); process.exit(2); }
    const d = await r.json();
    const evs = d.events || [];
    pages++;
    for (const e of evs) {
      const em = norm(e.email);
      if (!em) continue;
      if (!seen.has(em)) seen.set(em, new Set());
      seen.get(em).add(e.event);
      byEvent[e.event] = (byEvent[e.event] || 0) + 1;
    }
    if (pages % 10 === 0) console.log(`page ${pages}: offset ${offset}, unique emails ${seen.size}`);
    if (evs.length < 100) break;
    offset += 100;
    await sleep(2500);
  }
  const result = { tag, start, end, pages, uniqueEmails: seen.size, byEvent, emails: Object.fromEntries([...seen].map(([k, v]) => [k, [...v]])) };
  if (outFile) fs.writeFileSync(outFile, JSON.stringify(result, null, 2));
  console.log(JSON.stringify({ tag, start, end, pages, uniqueEmails: seen.size, byEvent }, null, 2));
}
main().catch(e => { console.error(e.message || e); process.exit(1); });
