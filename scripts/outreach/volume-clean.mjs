#!/usr/bin/env node
/**
 * Clean volume-verified.json/.csv before sending:
 *  - decode HTML entities and repair UTF-8 mojibake
 *  - normalize city strings (strip ZIP codes / street fragments)
 *  - derive a clean display_name for personalized email copy
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const JSON_PATH = path.join(ROOT, 'scripts/outreach/volume-verified.json');
const CSV_PATH = path.join(ROOT, 'scripts/outreach/volume-verified.csv');
const SEEDS = path.join(ROOT, 'scripts/outreach/volume-seeds.txt');

const ENTITIES = {
  '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&apos;': "'", '&#39;': "'",
  '&rsquo;': "'", '&lsquo;': "'", '&rdquo;': '"', '&ldquo;': '"',
  '&ndash;': '-', '&mdash;': '-', '&rarr;': '->', '&hellip;': '...', '&copy;': '(c)',
  '&reg;': '(r)', '&trade;': '(tm)', '&lt;': '<', '&gt;': '>'
};
function decode(s) {
  if (typeof s !== 'string') return s;
  let out = s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&[a-z]+;/gi, m => ENTITIES[m.toLowerCase()] ?? m);
  if (/[\uFFFD\u00C2\u00E2\u00C3]/.test(out)) {
    try {
      const fixed = Buffer.from(out, 'latin1').toString('utf8');
      if (!fixed.includes('\uFFFD') && fixed.length <= out.length + 2) out = fixed;
    } catch {}
  }
  return out.replace(/\s+/g, ' ').trim();
}
function cleanCity(s) {
  if (!s) return '';
  let c = decode(s).replace(/^\d+\s+/, '').replace(/\b\d{5}(-\d{4})?\b.*$/, '').replace(/,\s*[A-Z]{2}$/, '').trim();
  const parts = c.split(',').map(x => x.trim()).filter(Boolean);
  c = parts[0] || '';
  const words = c.split(/\s+/).filter(w => !/^(St|Ave|Street|Road|Rd|Blvd|Hwy|Dr|Suite|Ste|Unit|N|S|E|W|NE|NW|SE|SW)$/i.test(w));
  if (words.length > 3) c = words.slice(-2).join(' ');
  return c.replace(/[^a-zA-Z.\-\s]/g, '').trim();
}
function cityStateFromString(s) {
  if (!s) return { city: '', state: '' };
  const m = decode(s).match(/([A-Za-z.\-\s]+?),\s*([A-Z]{2})\s*\d{5}/);
  if (m) return { city: cleanCity(m[1]), state: m[2] };
  const m2 = decode(s).match(/([A-Za-z.\-\s]+?),\s*([A-Z]{2})$/);
  if (m2) return { city: cleanCity(m2[1]), state: m2[2] };
  return { city: '', state: '' };
}
const GENERIC = /^(contact|about|book|home|top|faq|frequently asked questions|our practice|services|med spa|medical spa|best medical ?spa|med spa services|medical spa & skin care treatments|med spa in|med spa services in|botox|neurotoxin|make an appointment|appointment|request appointment|welcome|get in touch|let'?s talk|locations?)\b/i;
const BRAND_WORDS = /(med\s?spa|medical\s?spa|aesthetics?|wellness|skin|spa|clinic|laser|beauty|injectables?|rejuvenation|bar|iv|studio|center|concierge|health|md|md,|academy|society)/i;
function fromDomain(url) {
  try {
    let h = new URL(url || '').hostname.replace(/^www\./, '').split('.')[0];
    h = h.replace(/[-_]+/g, ' ');
    h = h.replace(/([a-z])(medspa|medicalspa|aesthetics|wellness|spa|skin|clinic|laser|beauty|injectables|rejuvenation|iv|md)/gi, '$1 $2');
    h = h.replace(/\s+/g, ' ').trim();
    return h.replace(/\b\w/g, c => c.toUpperCase()).slice(0, 60);
  } catch { return ''; }
}
function displayName(title, url) {
  let t = decode(title || '')
    .replace(/&#\d+;|&#x[0-9a-f]+;/gi, '')
    .split(/\s*[|–—]\s*/)[0]
    .replace(/^(contact|about|book an appointment|book now|make an appointment)\s+(us\s+)?/i, '')
    .replace(/[?!.,'"”]+$/, '').trim();
  const bad = !t || t.length > 42 || GENERIC.test(t) || /\b(FAQ|instructions|membership|prices|services in|near me)\b/i.test(t)
    || /^med spa\b/i.test(t) || /^botox\b/i.test(t) || /[.·•]|#1|is now/i.test(t);
  if (bad || (!BRAND_WORDS.test(t) && t.split(/\s+/).length > 4)) {
    return fromDomain(url) || t.slice(0, 60);
  }
  return t.slice(0, 65);
}

const seeds = fs.readFileSync(SEEDS, 'utf8').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
  .map(line => { const [url, city = '', state = ''] = line.split('|').map(x => x.trim());
    try { return { host: new URL(url).hostname.replace(/^www\./, ''), city, state }; } catch { return null; } })
  .filter(Boolean);
const hintByHost = new Map();
for (const s of seeds) if (s.city && !hintByHost.has(s.host)) hintByHost.set(s.host, s);

// Addresses extracted from Wix/JS bundles that are not actually published on the clinic page
const BLOCKED_EMAILS = new Set(['issilbeautyspa@gmail.com']);
const rawRows = JSON.parse(fs.readFileSync(JSON_PATH, 'utf8'));
const rows = rawRows.filter(r => /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(r.email || '')
  && !r.email.includes('%') && !r.email.includes(':') && !BLOCKED_EMAILS.has(String(r.email).toLowerCase()));
const removed = rawRows.length - rows.length;
let fixedEntities = 0, filledCity = 0, named = 0;
for (const r of rows) {
  for (const k of Object.keys(r)) {
    if (k === 'display_name' || k === 'city') continue;
    const v = decode(r[k]);
    if (v !== r[k]) { r[k] = v; fixedEntities++; }
  }
  const parsed = cityStateFromString(r.city || '') .state ? cityStateFromString(r.city || '') : cityStateFromString(r.state || '');
  let city = parsed.city || cleanCity(r.city || '');
  let state = /^[A-Z]{2}$/.test(r.state || '') ? r.state : parsed.state;
  if (!city || !state) {
    let host = '';
    try { host = new URL(r.evidence_url || r.website_url || '').hostname.replace(/^www\./, ''); } catch {}
    const hint = hintByHost.get(host);
    if (hint) {
      if (!city && hint.city) { city = cleanCity(hint.city); filledCity++; }
      if (!state && /^[A-Z]{2}$/.test(hint.state)) state = hint.state;
    }
  }
  r.city = city;
  r.state = state || '';
  r.display_name = displayName(r.clinic_name, r.evidence_url || r.website_url);
  if (r.display_name) named++;
}
fs.writeFileSync(JSON_PATH, JSON.stringify(rows, null, 2) + '\n');
const head = ['lead_id','display_name','clinic_name','city','state','email','phone','website_url','evidence_url','evidence','verified_source'];
const esc = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s; };
fs.writeFileSync(CSV_PATH, [head.join(','), ...rows.map(r => head.map(h => esc(r[h])).join(','))].join('\n') + '\n');
console.log(JSON.stringify({ rows: rows.length, removed, fixedEntities, filledCity, named,
  stillNoCity: rows.filter(r => !r.city).length, stillNoPhone: rows.filter(r => !r.phone).length }, null, 2));
