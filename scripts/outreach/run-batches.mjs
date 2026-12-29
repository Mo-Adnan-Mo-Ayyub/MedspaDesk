#!/usr/bin/env node
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';

const root = process.cwd();
const node = process.execPath;
const send = path.join(root, 'scripts', 'outreach', 'brevo-send.mjs');
const log = path.join(root, 'data', 'outreach-batches-run.log');
fs.mkdirSync(path.dirname(log), { recursive: true });
function logLine(s){ const line = `[${new Date().toISOString()}] ${s}`; console.log(line); fs.appendFileSync(log, line + '\n'); }

function run(args, label){
  logLine(`START ${label}: ${args.join(' ')}`);
  const r = spawnSync(node, [send, ...args], { cwd: root, encoding: 'utf8', env: process.env });
  if (r.stdout) { fs.appendFileSync(log, r.stdout); process.stdout.write(r.stdout); }
  if (r.stderr) { fs.appendFileSync(log, r.stderr); process.stderr.write(r.stderr); }
  logLine(`END ${label} exit=${r.status}`);
  return r.status ?? 1;
}

// Miami next 5 (verified)
const miami = run(['--template','day1','--data','scripts/outreach/miami-queue.json','--only','MS-001,MS-003,MS-004,MS-008,MS-011','--limit','5','--interval','10'], 'miami-next-5');

// Dallas top 10
const dallas = run(['--template','day1','--data','scripts/outreach/dallas-queue.json','--limit','10','--interval','10'], 'dallas-top-10');

process.exit(miami === 0 && dallas === 0 ? 0 : 1);
