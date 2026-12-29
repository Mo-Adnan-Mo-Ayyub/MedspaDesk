#!/usr/bin/env node
/**
 * One-time helper to generate a GMAIL_REFRESH_TOKEN for autopilot reply/opt-out monitoring.
 *
 * Setup (do once, no secrets in chat):
 * 1. Google Cloud Console -> Enable "Gmail API"
 * 2. APIs & Services -> OAuth consent screen -> External -> add yourself as Test user
 * 3. Credentials -> Create Credentials -> OAuth client ID -> Desktop app
 * 4. Put GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET into C:\Users\HP\medspadesk\.env.local
 * 5. Run: node scripts/outreach/gmail-auth.mjs
 * 6. Open the printed URL, approve, paste the code back here
 * 7. Copy the printed refresh token into GitHub repo Secrets as GMAIL_REFRESH_TOKEN
 *    (also add GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET as GitHub Secrets)
 */
import fs from 'fs';
import path from 'path';
import readline from 'readline';

const ROOT = process.cwd();
function loadEnv() {
  const p = path.join(ROOT, '.env.local');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim();
  }
}
loadEnv();
const CLIENT_ID = process.env.GMAIL_CLIENT_ID;
const CLIENT_SECRET = process.env.GMAIL_CLIENT_SECRET;
if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error('Add GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET to .env.local first.');
  process.exit(1);
}
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(CLIENT_ID)}&redirect_uri=urn:ietf:wg:oauth:2.0:oob&response_type=code&scope=${encodeURIComponent(SCOPE)}&access_type=offline&prompt=consent`;
console.log('\nOpen this URL in your browser and approve Gmail read-only access:\n' + url + '\n');
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
rl.question('Paste the authorization code here: ', async code => {
  rl.close();
  try {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: CLIENT_ID, client_secret: CLIENT_SECRET,
        code: code.trim(), redirect_uri: 'urn:ietf:wg:oauth:2.0:oob', grant_type: 'authorization_code' })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(JSON.stringify(data));
    console.log('\nAdd these to GitHub repo Secrets (Settings -> Secrets and variables -> Actions):\n');
    console.log('GMAIL_CLIENT_ID=' + CLIENT_ID);
    console.log('GMAIL_CLIENT_SECRET=' + CLIENT_SECRET);
    console.log('GMAIL_REFRESH_TOKEN=' + data.refresh_token);
    console.log('\n(Keep these private; never paste them in chat.)');
  } catch (e) { console.error('Token exchange failed:', e.message); process.exit(1); }
});
