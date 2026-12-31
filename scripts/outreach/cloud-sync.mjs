#!/usr/bin/env node
/**
 * Bidirectional sync between local sends and cloud autopilot state.
 * Run on the local PC (optionally via Windows Task Scheduler at logon).
 *
 * - Pulls cloud commits, imports cloud-sent leads into local log (prevents local duplicates)
 * - Never lets a cloud 'sent' copy overwrite a local 'void-nodelivery' outcome
 * - Pushes new/updated local outcomes (including void/delivery updates) to cloud state
 * - Mirrors local suppressions into cloud state (so cloud fallback honors STOPs/bounces)
 * - Refreshes "at" on remaining queued leads so cloud knows the PC is alive
 *   (if the PC dies, timestamps expire after 30 min and cloud takes over)
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const ROOT = process.cwd();
const LOCAL = path.join(ROOT, 'data', 'outreach-log.json');
const LOCAL_SUPP = path.join(ROOT, 'data', 'outreach-suppression.json');
const STATE_LOG = path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-log.json');
const STATE_SUPP = path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-suppression.json');
const POLL_MS = 60000;
const QUEUE_REFRESH_MS = 10 * 60000;
const ONCE = process.argv.includes('--once');
function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return f; } }
function writeJson(p, v) { fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function git(args) { return spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }); }
const idKey = e => `${e.lead_id}|${e.template}`;
const norm = e => (e || '').toLowerCase().trim();

function sync() {
  const pull = git(['pull', '--rebase', 'origin', 'main']);
  if (pull.status !== 0) { git(['rebase', '--abort']); console.error('pull failed:', pull.stderr.trim()); return 0; }
  const local = readJson(LOCAL, []);
  const state = readJson(STATE_LOG, []);
  const now = Date.now();

  // 1. Import cloud-originated sends into local log (if local never saw that lead/template)
  const localByKey = new Map(local.map(e => [idKey(e), e]));
  const fromCloud = state.filter(e => e.status === 'sent' && !localByKey.has(idKey(e)));
  let localChanged = false;
  if (fromCloud.length) {
    for (const e of fromCloud) { local.push(e); localByKey.set(idKey(e), e); }
    writeJson(LOCAL, local);
    localChanged = true;
  }

  // 2. Push new/updated local outcomes to cloud state
  const stateKey = e => `${e.lead_id}|${e.template}|${e.at}`;
  const stateIndexByKey = new Map(state.map((e, i) => [stateKey(e), i]));
  const stateSentKeys = new Set(state.filter(s => s.status === 'sent').map(idKey));
  const localFresh = local.filter(e => e.status !== 'queued');
  let stateChanged = false;
  const fresh = [];
  for (const e of localFresh) {
    const k = stateKey(e);
    if (stateIndexByKey.has(k)) {
      const idx = stateIndexByKey.get(k);
      const s = state[idx];
      if (s.status !== e.status || (e.delivery && s.delivery !== e.delivery) || (e.voidReason && s.voidReason !== e.voidReason)) {
        const updated = { ...s, status: e.status };
        if (e.delivery) updated.delivery = e.delivery;
        if (e.voidReason) updated.voidReason = e.voidReason;
        state[idx] = updated;
        stateChanged = true;
      }
      continue;
    }
    if (stateSentKeys.has(idKey(e))) continue;
    fresh.push(e);
  }
  for (const e of fresh) {
    const idx = state.findIndex(s => idKey(s) === idKey(e) && s.status === 'queued');
    if (idx >= 0) state.splice(idx, 1);
    state.push(e);
    stateIndexByKey.set(stateKey(e), state.length - 1);
    if (e.status === 'sent') stateSentKeys.add(idKey(e));
    stateChanged = true;
  }

  // 2b. Mirror local suppressions into cloud state (STOPs, bounces, spam)
  const localSupp = readJson(LOCAL_SUPP, []);
  const stateSupp = readJson(STATE_SUPP, []);
  const stateSuppEmails = new Set(stateSupp.map(s => norm(s.email)));
  for (const s of localSupp) {
    const em = norm(s.email);
    if (em && !stateSuppEmails.has(em)) { stateSupp.push(s); stateSuppEmails.add(em); stateChanged = true; }
  }

  // 3. Heartbeat on remaining queued leads (cloud picks them up 30 min after PC stops syncing)
  const activeQueued = new Set(local.filter(e => e.status === 'queued').map(idKey));
  for (const s of state) {
    if (s.template !== 'day1' || s.status !== 'queued') continue;
    if (activeQueued.size && !activeQueued.has(idKey(s))) continue;
    if (now - new Date(s.at).getTime() >= QUEUE_REFRESH_MS) {
      s.queued_at = s.queued_at || s.at;
      s.at = new Date(now).toISOString();
      stateChanged = true;
    }
  }
  if (!stateChanged) return fromCloud.length;
  writeJson(STATE_LOG, state);
  writeJson(STATE_SUPP, stateSupp);
  const stamp = new Date().toISOString();
  git(['add', 'scripts/outreach/state/outreach-log.json', 'scripts/outreach/state/outreach-suppression.json']);
  if (git(['diff', '--cached', '--quiet']).status === 0) return fromCloud.length;
  git(['commit', '-m', `[autopilot-sync] ${stamp} +${fresh.length} local sends`]);
  const push = git(['push', 'origin', 'main']);
  if (push.status !== 0) console.error('push failed:', push.stderr.trim());
  else console.log(`[${stamp}] synced +${fresh.length} local, +${fromCloud.length} cloud (local changed=${localChanged})`);
  return fresh.length;
}

async function main() {
  for (;;) {
    try { sync(); } catch (e) { console.error('sync error:', e.message); }
    if (ONCE) break;
    await sleep(POLL_MS);
  }
}
main();
