#!/usr/bin/env node
/**
 * Repair pass for the Dec 30 Brevo free-plan daily-limit incident.
 *
 * Brevo API returned 201 + messageIds for sends after the account's daily
 * send quota was exhausted, but the relay dropped them (no events exist,
 * messageId lookup returns document_not_found). Our local log therefore
 * contains 'sent' entries that were never delivered.
 *
 * This script pulls Brevo events server-side filtered by tag=volume300
 * (spaced requests to respect rate limits), builds the set of emails with
 * requests/delivered events, and marks Dec 30+ volume300 'sent' log entries
 * with NO such event as 'void-nodelivery' so future volume-send runs retry them.
 * Writes only after a complete successful scan; aborts cleanly on 429.
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const LOG = path.join(ROOT, 'data', 'outreach-log.json');
const WINDOW_START = '2026-12-30';

function loadEnv() {
  const p = path.join(ROOT, '.env.local');
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = e => (e || '').toLowerCase().trim();

async function main() {
  loadEnv();
  const today = new Date().toISOString().slice(0, 10);
  const seen = new Set();
  let offset = 0, pages = 0;
  for (;;) {
    const url = `https://api.brevo.com/v3/smtp/statistics/events?startDate=${WINDOW_START}&endDate=${today}&limit=100&offset=${offset}&tags=volume300`;
    const r = await fetch(url, { headers: { 'api-key': process.env.BREVO_API_KEY, accept: 'application/json' } });
    if (r.status === 429) {
      console.log(`429 at offset ${offset} after ${pages} pages — aborting WITHOUT changes; re-run later.`);
      process.exit(2);
    }
    if (!r.ok) { console.log(`events status ${r.status} at offset ${offset} — aborting without changes.`); process.exit(2); }
    const d = await r.json();
    const evs = d.events || [];
    pages++;
    for (const e of evs) {
      if (e.event === 'requests' || e.event === 'delivered') seen.add(norm(e.email));
    }
    console.log(`page ${pages}: +${evs.length} events, unique delivered/requested emails=${seen.size}`);
    if (evs.length < 100) break;
    offset += 100;
    await sleep(20000);
  }

  const log = JSON.parse(fs.readFileSync(LOG, 'utf8'));
  let voided = 0, kept = 0;
  for (const e of log) {
    if (e.template !== 'volume300' || e.status !== 'sent' || !e.at || e.at < '2026-12-30T13:00:00Z') continue;
    if (seen.has(norm(e.to))) { kept++; continue; }
    e.status = 'void-nodelivery';
    e.voidReason = 'No Brevo requests/delivered event (free-plan daily sendLimit incident Dec 30); marked by repair-void-clinic.mjs for resend';
    voided++;
  }
  fs.writeFileSync(LOG, JSON.stringify(log, null, 2) + '\n');
  console.log(JSON.stringify({ deliveredOrRequested: seen.size, kept, voided }, null, 2));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
