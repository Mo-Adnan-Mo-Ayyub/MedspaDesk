#!/usr/bin/env node
/**
 * Keeps cloud autopilot state in sync with local sends.
 * Run on the local PC (optionally via Windows Task Scheduler at logon).
 * Polls data/outreach-log.json, appends new entries to scripts/outreach/state/outreach-log.json,
 * and pushes to GitHub main so GitHub Actions never duplicates local sends.
 */
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';

const ROOT = process.cwd();
const LOCAL = path.join(ROOT, 'data', 'outreach-log.json');
const STATE_LOG = path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-log.json');
const POLL_MS = 60000;
const ONCE = process.argv.includes('--once');
function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return f; } }
function writeJson(p, v) { fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
function git(args) { return spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }); }

function sync() {
  const local = readJson(LOCAL, []);
  const localFresh = local.filter(e => e.status !== 'queued');
  // Pull cloud commits first so our append is based on the latest state
  const pull = git(['pull','--rebase','origin','main']);
  if (pull.status !== 0) { git(['rebase','--abort']); console.error('pull failed:', pull.stderr.trim()); return 0; }
  const state = readJson(STATE_LOG, []);
  const key = e => `${e.lead_id}|${e.template}|${e.at}`;
  const seen = new Set(state.map(key));
  const fresh = localFresh.filter(e => !seen.has(key(e)));
  if (!fresh.length) return 0;
  for (const e of fresh) {
    // Replace queued placeholder for this lead/template with the real outcome
    const idx = state.findIndex(s => s.lead_id === e.lead_id && s.template === e.template && s.status === 'queued');
    if (idx >= 0) state.splice(idx, 1);
    state.push(e);
  }
  writeJson(STATE_LOG, state);
  const stamp = new Date().toISOString();
  git(['add','scripts/outreach/state/outreach-log.json']);
  const diff = git(['diff','--cached','--quiet']);
  if (diff.status === 0) return 0;
  git(['commit','-m',`[autopilot-sync] ${stamp} +${fresh.length} local sends`]);
  const push = git(['push','origin','main']);
  if (push.status !== 0) console.error('push failed:', push.stderr.trim());
  else console.log(`[${stamp}] synced ${fresh.length} local sends to cloud`);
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
