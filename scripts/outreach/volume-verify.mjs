#!/usr/bin/env node
/**
 * Verified-only public-email discovery for the 300-clinic volume test.
 * Reads scripts/outreach/volume-seeds.txt (one URL per line, optional " | City | ST"),
 * crawls homepage + contact page, extracts ONLY published emails, validates MX,
 * requires med-spa evidence, dedupes against all prior sends/suppressions,
 * and writes scripts/outreach/volume-verified.json + .csv.
 */
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';

const ROOT = process.cwd();
const SEEDS = path.join(ROOT, 'scripts/outreach/volume-seeds.txt');
const OUT_JSON = path.join(ROOT, 'scripts/outreach/volume-verified.json');
const OUT_CSV = path.join(ROOT, 'scripts/outreach/volume-verified.csv');
const CONCURRENCY = 8;

const JUNK = new Set(['example.com','example.org','wixpress.com','sentry.io','w3.org','schema.org','google.com',
  'facebook.com','instagram.com','youtube.com','tiktok.com','linkedin.com','twitter.com','godaddy.com',
  'squarespace.com','wordpress.org','cloudflare.com','jquery.com','bootstrapcdn.com','patientnow.com',
  'aestheticrecord.com','mindbodyonline.com','jane.app','setmore.com','meevo.com','googleapis.com','gstatic.com',
  'fontawesome.com','jsdelivr.net','cdnjs.cloudflare.com','wix.com','weebly.com','shopify.com','squarespace.net',
  'allured.com','scribd.com','issuu.com','pinterest.com','yelp.com','apify.com','b2bleadaid.com','ppc.co']);
const FREEMAIL = new Set(['gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com','icloud.com','live.com','me.com','protonmail.com','msn.com','comcast.net','att.net']);
const MEDSPA = /\b(med\s?spa|medical\s?spa|botox|dysport|xeomin|dermal\s?filler|hydrafacial|injectables?|sculptra|microneedling|laser\s?hair|emsculpt|prp|prf|weight\s?loss|aesthetic\s?clinic)\b/i;
const STATES = 'AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';
const CITY_RE = new RegExp(`([A-Z][a-zA-Z.\\-]+(?:\\s+[A-Z][a-zA-Z.\\-]+){0,2}),\\s*(${STATES})\\s+\\d{5}`, 'g');

const readJson = (p, f) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return f; } };
const writeJson = (p, v) => fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
const stripHtml = h => h.replace(/<script[\s\S]*?<\/script>/gi,' ').replace(/<style[\s\S]*?<\/style>/gi,' ')
  .replace(/<[^>]+>/g,' ').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&').replace(/&#39;|&apos;/g,"'")
  .replace(/&quot;/g,'"').replace(/\s+/g,' ').trim();
function emailsFrom(html, text) {
  const found = new Set();
  for (const m of html.matchAll(/mailto:([^\s"'<>?&]+)/gi)) {
    const raw = m[1].trim().replace(/\.$/, '');
    try { found.add(decodeURIComponent(raw)); } catch { found.add(raw); }
  }
  for (const m of text.matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)) found.add(m[1].trim());
  return [...found].map(e => e.toLowerCase()).filter(e => {
    const d = e.split('@')[1] || '';
    return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(e) && !e.includes('%') && !e.includes(':')
      && !JUNK.has(d) && !/\.(png|jpg|jpeg|gif|svg|webp|js|css|pdf)$/i.test(e) && e.length <= 100
      && !/^\d+$/.test(e.split('@')[0]);
  });
}
function titleFrom(html, url) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (m) {
    const parts = stripHtml(m[1]).split(/\s*[|–—-]\s*/).map(s => s.trim()).filter(Boolean);
    const specific = parts.find(p => !/^(contact|contact us|about|about us|home|book|book now|services|locations?|faq)$/i.test(p));
    if (specific) return specific.slice(0, 90);
  }
  try { return new URL(url).hostname.replace(/^www\./,''); } catch { return ''; }
}
function evidenceFacts(text) {
  const sentences = text.split(/(?<=[.!?])\s+/).filter(s => s.length > 30 && s.length < 240);
  const service = sentences.find(s => /\b(botox|fillers?|injectables?|sculptra|hydrafacial|emsculpt|weight loss|laser|microneedling|prp|prf)\b/i.test(s));
  const hours = sentences.find(s => /\b(closed|hours?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|by appointment|walk-?in)\b/i.test(s));
  const phone = text.match(/(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}/);
  return { service, hours, phone: phone ? phone[0] : '' };
}
async function fetchPage(url) {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(9000),
    headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36',
      accept: 'text/html,application/xhtml+xml' } });
  if (!res.ok) return null;
  if (!(res.headers.get('content-type') || '').includes('text/html')) return null;
  const html = await res.text();
  return { html, text: stripHtml(html), finalUrl: res.url };
}
function contactLinks(html, base) {
  const out = new Set();
  try {
    const root = new URL(base);
    for (const m of html.matchAll(/href=["']([^"']+)["']/gi)) {
      if (!/contact|about|team|location|faq/i.test(m[1])) continue;
      const u = new URL(m[1], root).toString();
      if (new URL(u).origin === root.origin) out.add(u);
    }
  } catch {}
  return [...out].slice(0, 3);
}
const mxCache = new Map();
async function validDomain(email) {
  const d = email.split('@')[1];
  if (FREEMAIL.has(d)) return true;
  if (mxCache.has(d)) return mxCache.get(d);
  try { const mx = await dns.resolveMx(d); const ok = mx.length > 0; mxCache.set(d, ok); return ok; }
  catch { mxCache.set(d, false); return false; }
}

async function processSeed(seed, knownEmails, knownDomains, knownSites) {
  const [rawUrl, cityHint = '', stateHint = ''] = seed.split('|').map(s => s.trim());
  if (!rawUrl || !/^https?:\/\//.test(rawUrl)) return null;
  let host;
  try { host = new URL(rawUrl).hostname.replace(/^www\./,''); } catch { return null; }
  if (JUNK.has(host) || knownSites.has(host)) return null;
  let page;
  try { page = await fetchPage(rawUrl); } catch { return null; }
  if (!page || !MEDSPA.test(page.text)) return null;
  const siteHost = new URL(page.finalUrl || rawUrl).hostname.replace(/^www\./,'');
  if (knownSites.has(siteHost)) return null;
  knownSites.add(siteHost);

  const urls = [page.finalUrl || rawUrl, ...contactLinks(page.html, page.finalUrl || rawUrl)];
  let chosen = null;
  for (const u of urls.slice(0, 3)) {
    let cur = u === (page.finalUrl || rawUrl) ? page : null;
    if (!cur) { try { cur = await fetchPage(u); } catch { continue; } }
    if (!cur || !MEDSPA.test(cur.text)) continue;
    const emails = emailsFrom(cur.html, cur.text);
    const pick = emails.find(e => !knownEmails.has(e) && !knownDomains.has(e.split('@')[1]));
    if (!pick || !(await validDomain(pick))) continue;
    const facts = evidenceFacts(cur.text);
    const loc = cur.text.match(CITY_RE);
    chosen = {
      email: pick, website_url: cur.finalUrl || u, evidence_url: cur.finalUrl || u,
      clinic_name: titleFrom(cur.html, cur.finalUrl || u) || siteHost,
      city: loc ? loc[1] : cityHint, state: loc ? loc[2] : stateHint,
      phone: facts.phone,
      evidence: `${facts.service || 'publishes med-spa services'} | ${facts.hours || 'publishes contact email for booking questions'}`
    };
    break;
  }
  if (!chosen) return null;
  knownEmails.add(chosen.email);
  if (!FREEMAIL.has(chosen.email.split('@')[1])) knownDomains.add(chosen.email.split('@')[1]);
  return chosen;
}

async function main() {
  if (!fs.existsSync(SEEDS)) throw new Error('volume-seeds.txt not found');
  const seeds = [...new Set(fs.readFileSync(SEEDS,'utf8').split(/\r?\n/).map(s=>s.trim()).filter(Boolean))];
  const stateDir = path.join(ROOT, 'scripts/outreach/state');
  const log = [...readJson(path.join(stateDir, 'outreach-log.json'), []), ...readJson(path.join(ROOT, 'data/outreach-log.json'), [])];
  const supp = [...readJson(path.join(stateDir, 'outreach-suppression.json'), []), ...readJson(path.join(ROOT, 'data/outreach-suppression.json'), [])];
  const prior = readJson(OUT_JSON, []);
  const knownEmails = new Set([
    ...prior.map(l => l.email.toLowerCase()), ...log.map(l => (l.to||'').toLowerCase()),
    ...supp.map(s => (s.email||'').toLowerCase()),
    ...readJson(path.join(stateDir,'master-queue.json'),[]).map(l => (l.email||'').toLowerCase())
  ]);
  const knownDomains = new Set([...knownEmails].map(e => e.split('@')[1]).filter(d => d && !FREEMAIL.has(d)));
  const knownSites = new Set();
  for (const l of prior) {
    for (const u of [l.website_url, l.evidence_url]) {
      try { knownSites.add(new URL(u).hostname.replace(/^www\./, '')); } catch {}
    }
  }
  const verified = prior.slice();
  let cursor = 0, processed = 0;
  async function worker() {
    while (cursor < seeds.length) {
      const i = cursor++;
      const r = await processSeed(seeds[i], knownEmails, knownDomains, knownSites);
      processed++;
      if (r) verified.push({ lead_id: `VOL-${String(verified.length + 1).padStart(3,'0')}`, ...r,
        verified_source: r.evidence_url, tier: 'A', status: 'ready' });
      if (processed % 25 === 0) console.log(`processed ${processed}/${seeds.length} verified=${verified.length}`);
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  writeJson(OUT_JSON, verified);
  const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s; };
  const head = ['lead_id','clinic_name','city','state','email','phone','website_url','evidence_url','evidence','verified_source'];
  fs.writeFileSync(OUT_CSV, [head.join(','), ...verified.map(r => head.map(h => esc(r[h])).join(','))].join('\n') + '\n');
  console.log(JSON.stringify({ seeds: seeds.length, processed, totalVerified: verified.length, added: verified.length - prior.length }, null, 2));
}
main().catch(e => { console.error(e); process.exit(1); });
