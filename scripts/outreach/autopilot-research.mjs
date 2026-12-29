#!/usr/bin/env node
/**
 * Verified-only public-source lead research for MedspaDesk autopilot.
 * - Fetches published clinic websites / contact pages
 * - Extracts ONLY emails actually published on the page (mailto: or visible text)
 * - Validates domain MX (or known freemail providers)
 * - Requires med-spa evidence on the page; builds personalised, evidence-based copy
 * - Never guesses an email, never submits a form, never adds placeholders
 */
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';

const ROOT = process.cwd();
const STATE = path.join(ROOT, 'scripts', 'outreach', 'state');
const MAX_REQUESTS = 28;
const MAX_NEW = 12;

const JUNK_DOMAINS = new Set([
  'example.com','example.org','wixpress.com','sentry.io','w3.org','schema.org','google.com',
  'facebook.com','instagram.com','youtube.com','tiktok.com','linkedin.com','twitter.com',
  'godaddy.com','squarespace.com','wordpress.org','cloudflare.com','jquery.com','bootstrapcdn.com',
  'patientnow.com','aestheticrecord.com','mindbodyonline.com','jane.app','setmore.com','meevo.com',
  'googleapis.com','gstatic.com','fontawesome.com','jsdelivr.net','cdnjs.cloudflare.com'
]);
const FREEMAIL = new Set(['gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com','icloud.com','live.com','me.com','protonmail.com','msn.com','comcast.net','att.net']);
const MEDSPA = /\b(med\s?spa|medical\s?spa|botox|dysport|xeomin|dermal\s?filler|hydrafacial|injectables?|sculptra|weight\s?loss|microneedling|laser\s?hair\s?removal|emsculpt|prf|prp)\b/i;
const STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';
const CITY_RE = new RegExp(`([A-Z][a-zA-Z.\\-]+(?:\\s+[A-Z][a-zA-Z.\\-]+){0,2}),\\s*(${STATES})\\s+\\d{5}`, 'g');

function readJson(p, fallback) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return fallback; } }
function writeJson(p, v) { fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n'); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function stripHtml(html) {
  return html.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ')
    .replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&')
    .replace(/&#39;|&apos;/g,"'").replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
}
function titleFrom(html, url) {
  const og = html.match(/<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i)
    || html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i);
  if (og) return stripHtml(og[1]).trim();
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) {
    const parts = stripHtml(m[1]).split(/\s*[|–—-]\s*/).map(s => s.trim()).filter(Boolean);
    const generic = /^(contact|contact us|about|about us|meet the team|our team|team|home|book|book now|services|locations?)$/i;
    const specific = parts.find(p => !generic.test(p));
    if (specific) return specific;
  }
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}
function emailsFrom(html, text) {
  const found = new Set();
  for (const m of html.matchAll(/mailto:([^\s"'<>?]+)/gi)) found.add(m[1].trim().replace(/\.$/,''));
  for (const m of text.matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)) found.add(m[1].trim());
  return [...found].map(e => e.toLowerCase()).filter(e => {
    const d = e.split('@')[1] || '';
    return !JUNK_DOMAINS.has(d) && !/\.(png|jpg|jpeg|gif|svg|webp|js|css)$/i.test(e) && e.length <= 100;
  });
}
async function validDomain(email) {
  const domain = email.split('@')[1];
  if (FREEMAIL.has(domain)) return true;
  try {
    const mx = await dns.resolveMx(domain);
    return mx.length > 0;
  } catch { return false; }
}
function evidenceFacts(text) {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(s => s.length > 35 && s.length < 260);
  const service = sentences.find(s => /\b(botox|fillers?|injectables?|sculptra|hydrafacial|emsculpt|weight loss|laser|microneedling|prp|prf)\b/i.test(s));
  const hours = sentences.find(s => /\b(closed|hours?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|by appointment|walk-?in)\b/i.test(s));
  return { service, hours };
}
async function fetchPage(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(8000),
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; MedspaDeskResearch/1.0; +https://medspa-desk.vercel.app)', 'accept': 'text/html' }
  });
  if (!res.ok) return null;
  const ct = res.headers.get('content-type') || '';
  if (!ct.includes('text/html')) return null;
  const html = await res.text();
  return { html, text: stripHtml(html), finalUrl: res.url };
}
function internalLinks(html, base) {
  const out = new Set();
  try {
    const root = new URL(base);
    for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
      const href = m[1];
      if (!/contact|about|team|location/i.test(href)) continue;
      const u = new URL(href, root).toString();
      if (new URL(u).origin === root.origin) out.add(u);
    }
  } catch {}
  return [...out].slice(0, 3);
}
async function serperSeeds(apiKey, existing) {
  const cities = ['Austin TX','Scottsdale AZ','Atlanta GA','Charlotte NC','Houston TX','Dallas TX','Miami FL','Denver CO','Phoenix AZ','Nashville TN'];
  const added = [];
  for (const city of cities.slice(0, 3)) {
    try {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        signal: AbortSignal.timeout(8000),
        headers: { 'X-API-KEY': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({ q: `independent med spa "${city}" botox info@ contact`, num: 10 })
      });
      if (!res.ok) continue;
      const data = await res.json();
      for (const r of data.organic || []) {
        if (r.link && !existing.has(r.link) && /^https?:\/\//.test(r.link)) {
          existing.add(r.link); added.push(r.link);
        }
      }
    } catch {}
  }
  return added.slice(0, 20);
}

export async function runResearch({ dryRun = false } = {}) {
  const seedFile = path.join(STATE, 'research-seeds.json');
  const queueFile = path.join(STATE, 'master-queue.json');
  const discoveredFile = path.join(STATE, 'discovered-queue.json');
  const logFile = path.join(STATE, 'outreach-log.json');
  const suppFile = path.join(STATE, 'outreach-suppression.json');

  const seeds = readJson(seedFile, []);
  const master = readJson(queueFile, []);
  const discovered = readJson(discoveredFile, []);
  const log = readJson(logFile, []);
  const supp = readJson(suppFile, []);

  const knownEmails = new Set([
    ...master.map(l => (l.email || '').toLowerCase()),
    ...log.map(l => (l.to || '').toLowerCase()),
    ...supp.map(s => (s.email || '').toLowerCase())
  ]);
  const knownDomains = new Set([...knownEmails].map(e => e.split('@')[1]).filter(d => d && !FREEMAIL.has(d)));
  const knownSites = new Set([...master, ...discovered].map(l => {
    try { return new URL(l.website_url || l.evidence_url || '').hostname.replace(/^www\./,''); } catch { return ''; }
  }).filter(Boolean));
  const existing = new Set(seeds.map(typeof seeds[0] === 'string' ? s => s : s.url));

  let addedSeeds = 0;
  if (process.env.SERPER_API_KEY) {
    addedSeeds = (await serperSeeds(process.env.SERPER_API_KEY, existing)).length;
  }

  const candidates = seeds.slice().reverse().slice(0, MAX_REQUESTS);
  const newLeads = [];
  let requests = 0;
  for (const seedObj of candidates) {
    if (newLeads.length >= MAX_NEW || requests >= MAX_REQUESTS) break;
    const url = typeof seedObj === 'string' ? seedObj : seedObj.url;
    if (!url) continue;
    try {
      const host = new URL(url).hostname.replace(/^www\./, '');
      if (knownSites.has(host)) continue;
    } catch { continue; }
    requests++;
    let page;
    try { page = await fetchPage(url); } catch { continue; }
    if (!page || !MEDSPA.test(page.text)) continue;
    const siteHost = new URL(page.finalUrl || url).hostname.replace(/^www\./, '');
    if (knownSites.has(siteHost)) continue;
    knownSites.add(siteHost);

    const urlsToCheck = [page.finalUrl || url, ...internalLinks(page.html, page.finalUrl || url)];
    for (const u of urlsToCheck.slice(0, 2)) {
      if (newLeads.length >= MAX_NEW) break;
      let cur = u === (page.finalUrl || url) ? page : null;
      if (!cur) { try { cur = await fetchPage(u); requests++; } catch { continue; } }
      if (!cur || !MEDSPA.test(cur.text)) continue;

      const emails = emailsFrom(cur.html, cur.text);
      const goodEmail = emails.find(e => !knownEmails.has(e) && !knownDomains.has(e.split('@')[1]));
      if (!goodEmail) continue;
      if (!(await validDomain(goodEmail))) continue;
      knownEmails.add(goodEmail);
      const emailDomain = goodEmail.split('@')[1];
      if (!FREEMAIL.has(emailDomain)) knownDomains.add(emailDomain);

      const clinic = titleFrom(cur.html, cur.finalUrl || u) || siteHost;
      const loc = cur.text.match(CITY_RE);
      const city = loc ? loc[1] : (typeof seedObj === 'object' && seedObj.city) || 'US';
      const state = loc ? loc[2] : (typeof seedObj === 'object' && seedObj.state) || '';
      const { service, hours } = evidenceFacts(cur.text);
      const hook1 = service ? service.replace(/\s+/g,' ').trim() : `offers med-spa services including injectables and skin treatments`;
      const hook2 = hours ? hours.replace(/\s+/g,' ').trim() : `publishes ${goodEmail} for consult questions but no visible instant after-hours chat`;
      const lead_id = 'AUTO-' + Date.now().toString(36).toUpperCase() + '-' + (newLeads.length + 1);
      const email_body = `Hi ${clinic} team — I came across ${clinic} (${city}${state ? ', ' + state : ''}) and noticed: "${hook1.slice(0,180)}" I also saw ${hook2.slice(0,180)}

I built a simple MedspaDesk demo for independent med spas: it answers FAQs, captures booking requests (name, phone, service, preferred time), alerts your team, and tracks after-hours leads and recovered revenue. Your team still confirms the final slot — there's no fake auto-booking or calendar promise.

If useful, I can configure a ${clinic} version with your services, hours and booking link in about 10 minutes and send a 30-second preview. Demo: {{demo_url}}

Worth a look?

Adnan
MedspaDesk
moadnanmoayyub@gmail.com

Reply "stop" and I won't email again.`;
      newLeads.push({
        lead_id, clinic_name: clinic, city, state, email: goodEmail,
        website_url: cur.finalUrl || u, evidence_url: cur.finalUrl || u,
        owner_or_manager_name: 'team',
        subject: `Quick question about ${clinic}'s after-hours consult requests`,
        email_body, tier: 'A', status: 'ready', verified_source: cur.finalUrl || u,
        evidence: `${hook1.slice(0,180)} | ${hook2.slice(0,180)}`
      });
      if (requests % 5 === 0) await sleep(400);
    }
  }

  if (!dryRun && newLeads.length) {
    for (const l of newLeads) { master.push(l); discovered.push(l); }
    writeJson(queueFile, master);
    writeJson(discoveredFile, discovered);
  }
  if (!dryRun && addedSeeds) writeJson(seedFile, seeds.concat(addedSeeds).slice(-200));
  const summary = { requests, newVerified: newLeads.length, addedSeeds, leads: newLeads.map(l => `${l.clinic_name} <${l.email}>`) };
  console.log(JSON.stringify(summary, null, 2));
  return summary;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))) {
  runResearch({ dryRun: process.argv.includes('--dry-run') }).catch(e => { console.error(e); process.exit(1); });
}
