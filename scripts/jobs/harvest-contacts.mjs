#!/usr/bin/env node
/**
 * Harvest PUBLISHED hiring contact emails for target companies.
 * Fetches each company's careers/job page + contact links, extracts only
 * emails actually published on those pages (mailto: or visible text),
 * MX-validates, dedupes against prior applications/suppressions.
 * Output: career/job-contacts.json (local only, gitignored with career/).
 */
import fs from 'fs';
import path from 'path';
import dns from 'dns/promises';

const ROOT = process.cwd();
const OUT = path.join(ROOT, 'career', 'job-contacts.json');
const APPLIED_LOG = path.join(ROOT, 'career', 'applications-log.json');
const SUPP_FILES = [
  path.join(ROOT, 'data', 'outreach-suppression.json'),
  path.join(ROOT, 'scripts', 'outreach', 'state', 'outreach-suppression.json'),
];

const COMPANIES = [
  { company: 'Corpshore', market: 'UAE', role: 'Cloud & DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://corpshore.ae/careers/jobs/cloud-devops-engineer-remote-uae', 'https://corpshore.ae'] },
  { company: 'Station70', market: 'Singapore', role: 'Platform Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://www.station70.com/careers/platform-engineer-singapore/', 'https://www.station70.com'] },
  { company: 'Iqvona', market: 'Singapore', role: 'Site Reliability / DevOps Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://iqvona.com/job-sre-engineer', 'https://iqvona.com'] },
  { company: 'Deel', market: 'Europe', role: 'DevOps Engineer', resume: 'eu-remote-devops.pdf',
    urls: ['https://jobs.deel.com/deel/job-details/189f9c4c-e72a-4e34-b196-1640cc804040/overview', 'https://www.deel.com/careers'] },
  { company: 'BairesDev', market: 'Europe', role: 'DevOps Engineer (Azure)', resume: 'eu-remote-devops.pdf',
    urls: ['https://www.bairesdev.com'] },
  { company: 'LemonEdge', market: 'Europe', role: 'Cloud Engineer (AWS & Azure)', resume: 'eu-remote-devops.pdf',
    urls: ['https://www.lemonedge.com'] },
  { company: 'CLPS Technology', market: 'Singapore', role: 'Cloud Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://www.clps.com.sg', 'https://www.clps.tech'] },
  { company: 'Zed Consulting', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://thezedconsulting.com/devops-engineer', 'https://thezedconsulting.com'] },
  { company: 'Tech and Touch', market: 'UAE', role: 'Cloud/DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://techandtouch.com/career', 'https://techandtouch.com'] },
  { company: 'KBA Global Services', market: 'UAE', role: 'Cloud & DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://kbaglobalservices.com'] },
  { company: 'Quest IT Consulting', market: 'UAE', role: 'Cloud Engineer', resume: 'uae-devops.pdf',
    urls: ['https://qitcs.com/careers.html', 'https://qitcs.com'] },
  { company: 'ECC Technologies', market: 'UAE', role: 'Cloud & DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://ecctechnologies.ai/careers', 'https://ecctechnologies.ai'] },
  { company: 'CoreAxis', market: 'UAE', role: 'Azure Cloud Engineer', resume: 'uae-devops.pdf',
    urls: ['https://coreaxis365.com/careers/azure-cloud-engineer', 'https://coreaxis365.com'] },
  { company: 'Ambifo', market: 'Singapore', role: 'Solution Architect - AWS', resume: 'singapore-cloud.pdf',
    urls: ['https://ambifo.com/careers/solution-architect-aws', 'https://ambifo.com'] },
  { company: 'ScienTec Consulting', market: 'Singapore', role: 'DevOps Engineer (Kubernetes/AWS)', resume: 'singapore-cloud.pdf',
    urls: ['https://jobs.kerrastech.com/v3/vacancy/3393914'] },
  // --- Volume expansion: agencies/consultancies with published contact emails (found via public search) ---
  { company: 'Pearson Carter', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://pearsoncarter.com/offices/dubai', 'https://pearsoncarter.com'] },
  { company: 'Ascent Global', market: 'UAE', role: 'Cloud/DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://ascentglobalgrp.com/employers', 'https://ascentglobalgrp.com'] },
  { company: 'Davidson Tech Recruitment', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://davidsontechrecruitment.com/contact-us', 'https://davidsontechrecruitment.com'] },
  { company: 'Minar Overseas', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://minaroverseasconnect.com/it-staffing', 'https://minaroverseasconnect.com'] },
  { company: 'Climbyt', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://climbyt.com/contact', 'https://climbyt.com'] },
  { company: 'IBEX Manpower', market: 'UAE', role: 'Cloud/DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://ibexmanpower.me/contact', 'https://ibexmanpower.me'] },
  { company: 'TASC Outsourcing', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://tascoutsourcing.com/en/specialisations/technology-engineering', 'https://tascoutsourcing.com'] },
  { company: 'Tecces', market: 'UAE', role: 'DevOps / Cloud Engineer', resume: 'uae-devops.pdf',
    urls: ['https://tecces.com/careers', 'https://tecces.com'] },
  { company: 'TekisHub', market: 'UAE', role: 'Cloud and DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://tekishub.com/ae/build/cloud-devops', 'https://tekishub.com'] },
  { company: 'Acme One', market: 'UAE', role: 'DevOps – Cloud', resume: 'uae-devops.pdf',
    urls: ['https://acme-one.com/career', 'https://acme-one.com'] },
  { company: 'Finrocks', market: 'UAE', role: 'Cloud & DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://finrocks.com'] },
  { company: 'CloudOps Velocity', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://cloudopsvelocity.com/contact', 'https://cloudopsvelocity.com'] },
  { company: 'Cloud Analogy', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://cloudanalogy.ae/devops-development', 'https://cloudanalogy.ae'] },
  { company: 'CygnusTech', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://cyggstech.com/hire-devops-engineers', 'https://cyggstech.com'] },
  { company: 'Megamind Consulting', market: 'Singapore', role: 'Cloud/DevOps Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://megamind.com.sg'] },
  { company: 'Nexadept', market: 'Singapore', role: 'Cloud Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://nexadept.com/contact-us', 'https://nexadept.com'] },
  { company: 'Wecruit', market: 'Singapore', role: 'DevOps Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://wecruit.com.sg/our-specialization/information-technology', 'https://wecruit.com.sg'] },
  { company: 'EPS Consultants', market: 'Singapore', role: 'DevOps Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://eps.com.sg/information-technology', 'https://eps.com.sg'] },
  { company: 'U3 Infotech', market: 'Singapore', role: 'Cloud/DevOps Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://www.u3infotech.com'] },
  { company: 'Solvix Asia', market: 'Singapore', role: 'DevOps Engineer', resume: 'singapore-cloud.pdf',
    urls: ['https://solvixasia.com/careers', 'https://solvixasia.com'] },
  { company: 'DevFixr', market: 'Europe', role: 'DevOps Engineer (talent network)', resume: 'eu-remote-devops.pdf',
    urls: ['https://devfixr.com/candidates', 'https://devfixr.com'] },
  { company: 'DistantJob', market: 'Europe', role: 'Sr DevOps Engineer', resume: 'eu-remote-devops.pdf',
    urls: ['https://distantjob.com/apply/sr-devops-engineer/', 'https://distantjob.com'] },
  { company: 'Halian', market: 'UAE', role: 'Cloud & DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://www.halian.com/professions/cloud-recruitment', 'https://www.halian.com'] },
  { company: 'Robert Walters UAE', market: 'UAE', role: 'Cloud/DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://www.robertwalters.ae/expertise/technology/cloud-devops-and-infrastructure-jobs.html', 'https://www.robertwalters.ae'] },
  { company: 'NES Fircroft', market: 'UAE', role: 'DevOps Engineer', resume: 'uae-devops.pdf',
    urls: ['https://www.nesfircroft.com'] },
];

const JUNK = new Set(['sentry.io','wixpress.com','googleapis.com','gstatic.com','cloudflare.com','facebook.com','instagram.com','linkedin.com','twitter.com','x.com','youtube.com','example.com','example.org','w3.org','schema.org','google.com','greenhouse.io','job-boards.greenhouse.io','boards.greenhouse.io','lever.co','ashbyhq.com','workable.com','remoteok.com','remotive.com','jobicy.com','ycombinator.com','hn.algolia.com','news.ycombinator.com','github.com','gitlab.com','bitbucket.org','medium.com','notion.site','substack.com','apple.com','amazon.com','microsoft.com','adobe.com','atlassian.com','zoom.us','calendly.com','hubspot.com','mailchimp.com','stripe.com','shopify.com','gravatar.com','doubleclick.net','googletagmanager.com','fontawesome.com','jsdelivr.net','cdnjs.cloudflare.com','unpkg.com','bootstrapcdn.com','jquery.com','wordpress.org','wix.com','squarespace.com','weebly.com','godaddy.com','namecheap.com']);
const FREEMAIL = new Set(['gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com','icloud.com','live.com','protonmail.com','proton.me','me.com','msn.com','gmx.com','gmx.de','web.de','yandex.com','zoho.com']);
const JUNK_LOCAL = /privacy|legal|press|media|support|sales|billing|abuse|security|noc|webmaster|dmca|unsubscribe|marketing|investor|noreply|no-reply|donotreply|postmaster|newsletter|events|sponsor|affiliate|compliance|dpo|gdpr|copyright|trademark|advertis|bounce|mailer-daemon|notification|accessib|accommodat|accomodat|dataprotection|data-protection|uspr|talentdata|customersuccess|customer-success|corporate\.comm|^pr$|^(?:pr|press)[._-]|^(?:newyork|nyc|london|paris|berlin|singapore|dubai|tokyo|sydney)@/i;
const GENERIC_INBOX = /^(careers?|jobs?|hiring|talent|recruit(?:ing|ment)?|hr|people|join(?:us)?|work(?:withus)?|apply|resume|cv)(?:[._-].*)?$|^(info|contact|hello|hi|office|admin|enquiries|inquiries|team|mail|ask|reception|general)$/i;
const US_ONLY_TEXT = /(?:must|required to)\s+(?:be\s+)?(?:legally\s+)?(?:authorized|eligible)\s+to\s+work\s+in\s+(?:the\s+)?(?:us|usa|united states)|authorized to work in the (?:us|usa|united states)|(?:must|have to)\s+(?:be\s+)?(?:located|reside|live|based)\s+in\s+(?:the\s+)?(?:us|usa|united states)|(?:us|usa|united states)[- ]only|remote\s*[-–(]\s*(?:us|usa|united states)\s*[-–)]?|only\s+(?:candidates|applicants)\s+(?:located|based)\s+in\s+(?:the\s+)?(?:us|usa|united states)|citizens?ship\s+(?:is\s+)?required|security clearance|ts\/sci/i;

function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return f; } }
function norm(e) { return (e || '').toLowerCase().trim(); }
const sleep = ms => new Promise(r => setTimeout(r, ms));

function decodeHtml(s) {
  return (s || '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&#x2f;/gi, '/')
    .replace(/&#(\d+);/g, (_, n) => { try { return String.fromCharCode(Number(n)); } catch { return ' '; } });
}
const stripHtml = h => decodeHtml(String(h || '')
  .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
function htmlToText(h) {
  return decodeHtml(String(h || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<[^>]+>/g, ' '))
    .split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).filter(Boolean).join('\n');
}

function emailsFrom(html, text) {
  const found = new Set();
  for (const m of String(html || '').matchAll(/mailto:([^\s"'<>?&]+)/gi)) {
    const raw = m[1].trim().replace(/\.$/, '');
    try { found.add(decodeURIComponent(raw)); } catch { found.add(raw); }
  }
  for (const m of String(text || '').matchAll(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/gi)) found.add(m[1].trim());
  return [...found].map(e => e.toLowerCase().replace(/[.,;:)]+$/, '')).filter(e => {
    const d = e.split('@')[1] || '';
    const local = e.split('@')[0] || '';
    return /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(e) && !e.includes('%') && !e.includes(':')
      && !JUNK.has(d) && !/\.(png|jpg|jpeg|gif|svg|webp|js|css|pdf|mp4)$/i.test(e) && e.length <= 100
      && !/^\d+$/.test(local) && !/(?:sentry|wixpress|example)\./.test(d);
  });
}

async function fetchJson(url, timeout = 30000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CareerResearch/1.0', accept: 'application/json' } });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
async function fetchPage(url) {
  const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', accept: 'text/html,application/xhtml+xml' } });
  if (!r.ok) throw new Error(`${r.status}`);
  const ct = r.headers.get('content-type') || '';
  if (ct && !/text\/html|application\/xhtml/i.test(ct)) throw new Error('not html');
  const html = await r.text();
  return { html, text: stripHtml(html), finalUrl: r.url };
}
function contactLinks(html, base) {
  const out = new Set();
  for (const m of String(html || '').matchAll(/href=["']([^"']+)["']/gi)) {
    const href = m[1];
    if (/(contact|career|hiring|jobs|about|team|imprint|impressum|company)/i.test(href) && !/\.(pdf|png|jpg|jpeg|zip|svg)$/i.test(href)) {
      try {
        const u = new URL(href, base);
        if (u.protocol === 'http:' || u.protocol === 'https:') out.add(u.href.split('#')[0]);
      } catch {}
    }
  }
  return [...out].slice(0, 5);
}

function roleOk(title, { senior = false } = {}) {
  const hay = String(title || '').toLowerCase().trim();
  if (!hay) return false;
  if (/salesforce|power ?platform|power ?apps|power ?bi|smart manufacturing|security lead|solutions? (engineer|architect|consultant)|implementation|consultant|recruit|marketing|product manager|project manager|program manager|\bsales\b|account executive|customer success|support engineer|technician|data engineer|data platform|data infrastructure|machine learning|\bml\b|android|\bios\b|frontend|front-end|full[- ]stack|mobile|analyst|designer|intern\b|graduate|devrel|developer advocate|\bqa\b|test engineer|business analyst|presales|pre-sales|\bsap\b|oracle|servicenow|workday/.test(hay)) return false;
  if (!/devops|dev ops|site reliability|\bsre\b|cloud|platform|infrastructure|kubernetes|\bk8s\b|\baws\b|azure|linux|systems? (engineer|administrator)|solution architect/.test(hay)) return false;
  if (/\b(principal|staff|director|vp|head|manager|chief|trainee|lead)\b/.test(hay)) return false;
  if (!senior && /\b(senior|sr\.?)\b/.test(hay)) return false;
  return true;
}

const REJECT_LOC = /united states|\bnorth america\b|\bcanada\b|\bus[ -]only\b|\bus[ -]based\b|\bus remote\b|remote\s*[-–(]\s*us\s*[-–)]?|must (be|reside|live|based)[^.\n]{0,40}\b(us|usa|united states)\b|authorized to work in the (us|usa|united states)|security clearance|\bts\/sci\b|\bon-?site\b|\bhybrid\b|,\s*(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b|\b(new york|san francisco|seattle|austin|boston|chicago|los angeles|denver|atlanta|toronto|vancouver|palo alto|mountain view|sunnyvale|washington,? d\.?c\.?|nyc|bay area|los gatos|menlo park|redwood city|cambridge, ma|arlington, va|reston|mclean|linthicum|ft\.? meade|fort meade|sterling, va)\b/i;
const ALLOW_LOC = /worldwide|anywhere|global|remote|emea|europe|european|asia|apac|india|singapore|uae|dubai|abu dhabi|united arab|middle east|\bgcc\b|\bgulf\b|germany|netherlands|poland|portugal|spain|united kingdom|\buk\b|ireland|estonia|lithuania|latvia|france|sweden|denmark|finland|switzerland|austria|belgium|czech|romania|bulgaria|serbia|croatia|greece|hungary|slovakia|slovenia|malaysia|indonesia|philippines|vietnam|thailand|japan|australia|new zealand|africa|kenya|nigeria|brazil|argentina|latam|latin america|world|international|borderless|any country|any location|berlin|london|amsterdam|dublin|lisbon|warsaw|madrid|barcelona|paris|stockholm|munich|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|chennai|gurgaon|gurugram|noida/i;
function locDecision(text) {
  const s = String(text || '').trim();
  // Case-sensitive US abbreviation check to avoid matching the pronoun "us".
  const usAbbrev = /(^|[^A-Za-z])U\.?S\.?A?($|[^A-Za-z])/.test(s);
  if (usAbbrev || REJECT_LOC.test(s)) return { ok: false, market: 'Europe' };
  if (!s) return { ok: true, market: 'Europe' };
  if (!ALLOW_LOC.test(s)) return { ok: false, market: 'Europe' };
  if (/uae|dubai|abu dhabi|emirates|united arab|middle east|\bgcc\b|\bgulf\b|saudi|qatar|kuwait|bahrain|oman/i.test(s)) return { ok: true, market: 'UAE' };
  if (/singapore|apac|\basia\b|india|malaysia|indonesia|philippines|vietnam|thailand|japan|australia|new zealand|hong kong|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|chennai|gurgaon|gurugram|noida/i.test(s)) return { ok: true, market: 'Singapore' };
  return { ok: true, market: 'Europe' };
}
const MARKET_RESUME = { UAE: 'uae-devops.pdf', Singapore: 'singapore-cloud.pdf', Europe: 'eu-remote-devops.pdf' };

function emailScore(e, sourceHost = '') {
  const [local, dom] = e.split('@');
  let s = 20;
  if (/^(careers?|jobs?|hiring|talent|recruit(ing|ment|er|ers)?|hr|people|join(?:us)?|work(?:withus)?|apply|resume|cv)(?:[._-].*)?$/i.test(local)) s = -200;
  else if (/^(careers?|jobs?|hiring|talent|recruit|hr|people|join|apply)/i.test(local)) s = -160;
  else if (/^(info|contact|hello|hi|hola|office|admin|enquiries|inquiries|team|mail|ask|reception|general)$/i.test(local)) s = -120;
  if (JUNK_LOCAL.test(local)) s = 400;
  if (FREEMAIL.has(dom)) s += 60;
  if (sourceHost && dom === sourceHost.replace(/^www\./, '')) s -= 30;
  return s;
}

const mxCache = new Map();
async function validDomain(email) {
  const d = email.split('@')[1];
  if (FREEMAIL.has(d)) return true;
  if (mxCache.has(d)) return mxCache.get(d);
  try { const mx = await dns.resolveMx(d); const ok = mx.length > 0; mxCache.set(d, ok); return ok; }
  catch { mxCache.set(d, false); return false; }
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) { const idx = i++; try { out[idx] = await fn(items[idx], idx); } catch (e) { out[idx] = { error: e.message }; } }
  });
  await Promise.all(workers);
  return out;
}

function hrefsOn(html, base) {
  const out = [];
  for (const m of String(html || '').matchAll(/href=["']([^"']+)["']/gi)) {
    try { out.push(new URL(decodeHtml(m[1]), base).href); } catch {}
  }
  return out;
}
function sanitizeCompanyName(s) {
  return String(s || '').replace(/^careers\s+at\s+/i, '').replace(/\s+/g, ' ').trim();
}
function rootDomain(host) {
  const h = String(host || '').toLowerCase().replace(/^www\./, '');
  const parts = h.split('.');
  if (parts.length <= 2) return h;
  const twoPartTlds = ['co.uk','org.uk','com.au','net.au','co.nz','com.sg','co.in','com.br','co.za','com.my','co.id','com.ph','co.jp','com.mx','com.tr','com.hk','com.tw','co.kr','com.cn','com.ar','co.il','com.co','com.pe'];
  const last2 = parts.slice(-2).join('.');
  if (twoPartTlds.includes(last2) && parts.length >= 3) return parts.slice(-3).join('.');
  return parts.slice(-2).join('.');
}
function companyFromDomain(domain) {
  const root = rootDomain(domain).split('.')[0];
  const special = { 'hellofresh': 'HelloFresh', 'airbnb': 'Airbnb', 'n26': 'N26', 'dbtlabs': 'dbt Labs', 'remotecom': 'Remote', 'particle41': 'Particle41' };
  if (special[root]) return special[root];
  return root.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}
function nameFromHtml(html, fallback, jobTitle = '') {
  const bad = (n) => {
    if (!n || n.length < 2 || n.length > 40) return true;
    if (/careers|jobs|job application|greenhouse|workable|lever|ashby|apply/i.test(n)) return true;
    if (/customizable|hiring software|tracker|^meet\s|\bats\b|job board|welcome|official site/i.test(n)) return true;
    if (jobTitle && (norm(n).includes(norm(jobTitle)) || norm(jobTitle).includes(norm(n)))) return true;
    return false;
  };
  const og = String(html || '').match(/<meta[^>]+(?:property|name)=["']og:site_name["'][^>]+content=["']([^"']+)/i);
  const ogName = sanitizeCompanyName(og ? decodeHtml(og[1].trim()) : '');
  if (!bad(ogName)) return ogName;
  const t = decodeHtml((String(html || '').match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '');
  const at = t.match(/\bat\s+([^|<–—-]+)/i);
  const atName = sanitizeCompanyName(at ? at[1] : '');
  if (!bad(atName)) return atName;
  const first = sanitizeCompanyName(t.split(/\s*[|–—-]\s*/)[0].replace(/^Job Application for\s+/i, '').replace(/\s+at\s+.*$/i, '').trim());
  if (!bad(first)) return first;
  return fallback;
}
function prettifyToken(token) {
  const t = token.replace(/[-_]?\d+$/,'').replace(/[-_]+/g, ' ').trim();
  return t.replace(/\b\w/g, c => c.toUpperCase()) || token;
}

async function crawlSite(domain, fallbackName) {
  const emails = new Map();
  let name = fallbackName;
  const seen = new Set();
  const urls = [`https://${domain}/`];
  for (let idx = 0; idx < urls.length && idx < 6; idx++) {
    const u = urls[idx];
    if (seen.has(u)) continue;
    seen.add(u);
    try {
      const p = await fetchPage(u);
      if (idx === 0) name = nameFromHtml(p.html, fallbackName) || fallbackName;
      for (const e of emailsFrom(p.html, p.text)) if (!emails.has(e)) emails.set(e, p.finalUrl);
      if (idx === 0) for (const link of contactLinks(p.html, p.finalUrl)) { try { if (new URL(link).hostname.replace(/^www\./, '') === domain.replace(/^www\./, '') && !seen.has(link)) urls.push(link); } catch {} }
    } catch {}
  }
  return { name, emails: [...emails.keys()], sources: emails };
}

// ---------- dynamic sources ----------

async function sourceHN(tryAdd) {
  let added = 0;
  let stories;
  try {
    stories = await fetchJson('https://hn.algolia.com/api/v1/search_by_date?query=' + encodeURIComponent('Ask HN: Who is hiring?') + '&tags=story&hitsPerPage=20', 30000);
  } catch (e) { console.log('HN story fetch failed:', e.message); return 0; }
  const threads = (stories.hits || []).filter(h => /^Ask HN: Who is hiring\?/i.test(h.title || '')).slice(0, 3);
  for (const th of threads) {
    let data;
    try { data = await fetchJson(`https://hn.algolia.com/api/v1/search?tags=comment,story_${th.objectID}&hitsPerPage=1000`, 30000); } catch (e) { console.log('HN thread fetch failed:', th.objectID, e.message); continue; }
    for (const h of data.hits || []) {
      const text = htmlToText(h.comment_text || '');
      if (!text) continue;
      const lines = text.split('\n').filter(Boolean);
      const firstLine = lines[0].trim();
      const header = lines.slice(0, 2).join('\n').slice(0, 400);
      const segs = firstLine.split(/\s*(?:\||—|–|\s-\s)\s*/).map(s => s.trim()).filter(Boolean);
      // Role must be in the HEADER (first line), not just anywhere in the body text.
      const roleSeg = segs.find(x => x.length <= 70 && !/^https?:\/\//i.test(x) && /devops|dev ops|site reliability|\bsre\b|cloud|platform|infrastructure|kubernetes|\bk8s\b/.test(x) && roleOk(x, { senior: true }));
      if (!roleSeg) continue;
      const loc = locDecision(header);
      if (!loc.ok) continue;
      const emails = emailsFrom('', text).filter(e => !JUNK_LOCAL.test(e.split('@')[0]));
      if (!emails.length) continue;
      let company = (segs[0] || '').replace(/^Ask HN[:\s-]*/i, '').replace(/\s+is hiring\b.*$/i, '').replace(/\s*\([^)]*\)\s*$/, '').trim().slice(0, 50);
      if (!company || company.length < 2 || /^https?:\/\//i.test(company)) company = companyFromDomain(emails[0].split('@')[1]);
      else if (company === company.toLowerCase()) company = company.replace(/\b(llc|ltd|inc|gmbh|ab|bv|plc)\b/gi, m => m.toUpperCase()).replace(/\b\w/g, c => c.toUpperCase()).replace(/\bLlc\b/, 'LLC');
      let role = roleSeg.replace(/^(we(?:'re| are)\s+hiring\s+(for\s+)?)/i, '').replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*[|@].*$/, '').trim().slice(0, 60) || 'DevOps / Cloud Engineer';
      const ok = await tryAdd({ company, emails, role, market: loc.market, sourceUrl: `https://news.ycombinator.com/item?id=${h.objectID}`, source: 'hn-whoishiring', speculative: false });
      if (ok) added++;
    }
  }
  return added;
}

async function sourceJobicy(tryAdd) {
  let added = 0;
  const seen = new Set();
  for (const tag of ['devops', 'cloud', 'aws', 'azure', 'kubernetes', 'sre', 'infrastructure']) {
    let d;
    try { d = await fetchJson(`https://jobicy.com/api/v2/remote-jobs?count=50&tag=${tag}`, 25000); } catch (e) { console.log('jobicy fetch failed:', tag, e.message); continue; }
    for (const j of d.jobs || []) {
      const url = j.url || '';
      if (url && seen.has(url)) continue;
      if (url) seen.add(url);
      const title = String(j.jobTitle || '').trim();
      if (!roleOk(title, { senior: true })) continue;
      const loc = locDecision(j.jobGeo || '');
      if (!loc.ok) continue;
      const desc = j.jobDescription || '';
      const emails = emailsFrom(desc, htmlToText(desc)).filter(e => !JUNK_LOCAL.test(e.split('@')[0]));
      if (!emails.length) continue;
      const ok = await tryAdd({ company: String(j.companyName || '').trim(), emails, role: title, market: loc.market, sourceUrl: url, source: 'jobicy', speculative: false });
      if (ok) added++;
    }
    await sleep(300);
  }
  return added;
}

async function sourceRemotive(tryAdd) {
  let added = 0;
  const seen = new Set();
  for (const q of ['devops', 'cloud', 'sre', 'kubernetes', 'aws', 'azure', 'platform']) {
    let d;
    try { d = await fetchJson(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(q)}&limit=100`, 25000); } catch (e) { console.log('remotive fetch failed:', q, e.message); continue; }
    for (const j of d.jobs || []) {
      const url = j.url || '';
      if (url && seen.has(url)) continue;
      if (url) seen.add(url);
      const title = String(j.title || '').trim();
      if (!roleOk(title, { senior: true })) continue;
      const loc = locDecision(j.candidate_required_location || '');
      if (!loc.ok) continue;
      const desc = j.description || '';
      const emails = emailsFrom(desc, htmlToText(desc)).filter(e => !JUNK_LOCAL.test(e.split('@')[0]));
      if (!emails.length) continue;
      const ok = await tryAdd({ company: String(j.company_name || '').trim(), emails, role: title, market: loc.market, sourceUrl: url, source: 'remotive', speculative: false });
      if (ok) added++;
    }
    await sleep(300);
  }
  return added;
}

const EXTRA_GH_BOARDS = [
  'remotecom', 'gitlab', 'automattic', 'zapier', 'grafana', 'hashicorp', 'sentry', 'elastic', 'cloudflare',
  'datadog', 'mongodb', 'twilio', 'stripe', 'dropbox', 'reddit', 'discord', 'figma', 'notion', 'airbnb',
  'asana', 'braze', 'intercom', 'zendesk', 'postman', 'freshworks', 'canonical', 'doist', 'buffer', 'hotjar',
  'teamwork', 'toggl', 'pipedrive', 'gorgias', 'matomo', 'yoast', 'kinsta', 'wpengine', 'wistia', 'hubspot',
  'amplitude', 'mixpanel', 'airtable', 'retool', 'dbtlabs', 'fivetran', 'planetscale', 'netlify', 'fastly',
  'digitalocean', 'consensys', 'chainalysis', 'kraken', 'preply', 'coursera', 'udemy', 'duolingo', 'grammarly',
  'canva', 'miro', 'clickup', 'calendly', 'typeform', 'surveymonkey', 'tide', 'revolut', 'monzo', 'wise', 'n26',
  'klarna', 'adyen', 'pleo', 'personio', 'hellofresh', 'deliveryhero', 'berlin', 'aboutyou', 'innoq', 'trustedshops',
  'project44', 'celonis', 'navan', 'personio', 'contentful', 'staffbase', 'lingoda', 'babbel', 'traderepublic',
];

async function sourceGreenhouse(tryAdd, companySet) {
  let added = 0;
  const staticTokens = ['distantjob','cyware','clara','dropzoneai','capitaltg','tomorrow','infuse','particle41llc','fundraiseup'];
  const tokens = [...new Set([...staticTokens, ...EXTRA_GH_BOARDS])];
  const cachePath = path.join(ROOT, 'career', 'job-harvest-cache.json');
  const cache = readJson(cachePath, { greenhouse: {} });
  if (!cache.greenhouse) cache.greenhouse = {};
  const now = Date.now();
  let results;
  results = await mapLimit(tokens, 6, async (token) => {
    const last = cache.greenhouse[token] ? new Date(cache.greenhouse[token]).getTime() : 0;
    if (now - last < 20 * 3600 * 1000) return 0;
    cache.greenhouse[token] = new Date().toISOString();
    let data;
    try { data = await fetchJson(`https://boards-api.greenhouse.io/v1/boards/${token}/jobs?content=true`, 30000); } catch { return 0; }
    const jobs = data.jobs || [];
    if (!jobs.length) return 0;
    const matching = jobs.filter(j => {
      const title = j.title || '';
      const locName = (j.location || {}).name || '';
      if (!roleOk(title, { senior: true })) return false;
      if (!locDecision(locName).ok) return false;
      if (US_ONLY_TEXT.test(htmlToText(j.content || ''))) return false;
      return true;
    });
    if (!matching.length) return 0;
    const first = matching[0];
    const loc = locDecision((first.location || {}).name || '');
    const role = String(first.title || 'DevOps / Cloud Engineer').trim();
    const sourceUrl = first.absolute_url || '';
    // 1) emails published in job descriptions
    const emailMap = new Map();
    for (const j of jobs) {
      const txt = htmlToText(j.content || '');
      for (const e of emailsFrom(j.content || '', txt)) if (!emailMap.has(e)) emailMap.set(e, j.absolute_url || sourceUrl);
    }
    let ghPage = null;
    try { ghPage = await fetchPage(sourceUrl); } catch {}
    const ghHost = (() => { try { return new URL(ghPage ? ghPage.finalUrl : sourceUrl).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const isAtsHost = /greenhouse|lever\.co|ashbyhq|workable|myworkday|smartrecruiters|recruitee|bamboohr|jobvite|icims|breezy|jazzhr|teamtailor|applytojob|paylocity|adp\.com|ultipro/i.test(ghHost);
    // Only trust generic/hiring inboxes from job descriptions (not accessibility/privacy/personal addresses)
    const descEmails = [...emailMap.keys()].filter(e => !JUNK_LOCAL.test(e.split('@')[0]) && GENERIC_INBOX.test(e.split('@')[0]));
    if (descEmails.length) {
      const sampleSrc = emailMap.get(descEmails[0]) || sourceUrl;
      const fallbackName = companyFromDomain(ghHost && !isAtsHost ? ghHost : descEmails[0].split('@')[1]);
      const company = ghPage ? nameFromHtml(ghPage.html, fallbackName, role) : fallbackName;
      const ok = await tryAdd({ company, emails: descEmails, role, market: loc.market, sourceUrl: sampleSrc, source: `greenhouse:${token}`, speculative: false });
      if (ok) return 1;
    }
    // Crawl company website discovered from the job page
    if (!ghPage) return 0;
    const siteFallback = companyFromDomain(ghHost && !isAtsHost ? ghHost : token + '.com');
    const companyName = nameFromHtml(ghPage.html, siteFallback, role);
    if (companySet.has(norm(companyName))) return 0;
    const ignoreHost = /greenhouse|google|gstatic|fonts|linkedin|facebook|twitter|x\.com|instagram|youtube|apple\.com|workday|lever\.co|ashbyhq|workable|myworkdayjobs|recruitee|bamboohr|jobvite|smartrecruiters|icims|paylocity|adp\.com|ultipro|glassdoor|indeed|comparably|builtin|wellfound|medium\.com|github\.com|w3\.org|schema\.org|cloudflare|amazonaws|cloudfront|doubleclick|typekit|adobe\.com|microsoft\.com|office\.com|sharepoint|zoom\.us|calendly|hubspot|mailchimp|stripe\.com|shopify|gravatar|googletagmanager|cdn|jquery|bootstrap/i;
    const hosts = [];
    if (ghHost && !isAtsHost) hosts.push(rootDomain(ghHost));
    for (const href of hrefsOn(ghPage.html, ghPage.finalUrl)) {
      try {
        const rd = rootDomain(new URL(href).hostname);
        if (!rd.includes('.') || ignoreHost.test(rd) || JUNK.has(rd)) continue;
        if (!hosts.includes(rd)) hosts.push(rd);
      } catch {}
    }
    const stem = token.replace(/[-_]?\d+$/,'').replace(/[^a-z0-9]/gi, '').toLowerCase();
    const chosenHost = hosts.find(h => h.replace(/[^a-z0-9]/gi, '').includes(stem.slice(0, Math.min(stem.length, 7)))) || hosts[0];
    if (!chosenHost) return 0;
    const site = await crawlSite(chosenHost, companyName);
    const emails = site.emails.filter(e => !JUNK_LOCAL.test(e.split('@')[0]));
    if (!emails.length) return 0;
    const ok = await tryAdd({ company: companyFromDomain(chosenHost), emails, role, market: loc.market, sourceUrl: sourceUrl || `https://${chosenHost}/`, source: `greenhouse-site:${token}`, speculative: true });
    return ok ? 1 : 0;
  });
  added = results.reduce((a, x) => a + (typeof x === 'number' ? x : 0), 0);
  try { fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2) + '\n'); } catch {}
  return added;
}

async function crawlUrls(seedUrls, fallbackName) {
  const emails = new Map();
  const seen = new Set();
  const queue = [...seedUrls];
  let name = fallbackName;
  let first = true;
  for (let idx = 0; idx < queue.length && seen.size < 6; idx++) {
    const u = queue[idx];
    if (!u || seen.has(u)) continue;
    seen.add(u);
    try {
      const p = await fetchPage(u);
      if (first) { name = nameFromHtml(p.html, fallbackName) || fallbackName; first = false; }
      for (const e of emailsFrom(p.html, p.text)) if (!emails.has(e)) emails.set(e, p.finalUrl);
      const baseHost = rootDomain(new URL(p.finalUrl).hostname);
      for (const link of contactLinks(p.html, p.finalUrl)) {
        try {
          const lh = new URL(link).hostname;
          if (/greenhouse|lever\.co|ashbyhq|workable|myworkday|smartrecruiters|bamboohr|workday|icims|jobvite|recruitee|breezy|jazzhr|teamtailor|linkedin|facebook|twitter|x\.com|instagram|youtube/i.test(lh)) continue;
          if (rootDomain(lh) === baseHost && !seen.has(link)) queue.push(link);
        } catch {}
      }
    } catch {}
  }
  return { name, emails: [...emails.keys()] };
}

async function sourceRemoteList(tryAdd, companySet) {
  const dataset = readJson(path.join(ROOT, 'career', 'remote-companies.json'), []);
  if (!Array.isArray(dataset) || !dataset.length) return 0;
  const progressPath = path.join(ROOT, 'career', 'job-remote-progress.json');
  const progress = readJson(progressPath, {});
  const now = Date.now();
  const techRe = /devops|cloud|aws|azure|kubernetes|infrastructure|sre|terraform|\bgcp\b|docker|linux|site reliability/i;
  const candidates = dataset
    .filter(c => c.title && (c.website || c.careers_url) && !/^americas$/i.test(c.region || '') && c.remote_policy !== 'hybrid')
    .sort((a, b) => (techRe.test((b.technologies || []).join(' ')) ? 1 : 0) - (techRe.test((a.technologies || []).join(' ')) ? 1 : 0));
  const batchSize = Number(process.env.REMOTE_BATCH || 150);
  const skipRecent = 5 * 24 * 3600 * 1000;
  const todo = [];
  for (const c of candidates) {
    const slug = c.slug || norm(c.title);
    const p = progress[slug];
    if (p && now - new Date(p.checkedAt).getTime() < skipRecent) continue;
    if (companySet.has(norm(c.title))) { progress[slug] = { checkedAt: new Date().toISOString(), skipped: 'known-company' }; continue; }
    todo.push(c);
    if (todo.length >= batchSize) break;
  }
  let added = 0;
  let processed = 0;
  await mapLimit(todo, 6, async (c) => {
    const slug = c.slug || norm(c.title);
    const seeds = [];
    if (c.careers_url) seeds.push(c.careers_url);
    if (c.website) seeds.push(c.website);
    let host = '';
    try { host = new URL(c.website || c.careers_url).hostname.replace(/^www\./, ''); } catch {}
    if (host && !/greenhouse|lever\.co|ashbyhq|workable|myworkday|bamboohr|recruitee|smartrecruiters|jobvite|icims|breezy|jazzhr|teamtailor/i.test(host)) {
      const home = `https://${rootDomain(host)}/`;
      if (!seeds.some(s => s.replace(/\/$/, '') === home.replace(/\/$/, ''))) seeds.push(home);
    }
    const uniq = [...new Set(seeds)].slice(0, 4);
    if (!uniq.length) { progress[slug] = { checkedAt: new Date().toISOString(), found: false }; return; }
    const site = await crawlUrls(uniq, c.title);
    const seedRoots = new Set();
    for (const u of uniq) { try { seedRoots.add(rootDomain(new URL(u).hostname)); } catch {} }
    const emails = site.emails.filter(e => !JUNK_LOCAL.test(e.split('@')[0]) && seedRoots.has(rootDomain(e.split('@')[1] || '')));
    let ok = false;
    if (emails.length) {
      const market = /asia-pacific/i.test(c.region || '') ? 'Singapore' : 'Europe';
      const siteName = sanitizeCompanyName(site.name || '');
      const finalName = (siteName.length >= 2 && siteName.length <= 40 && !/[|–—]/.test(siteName)) ? siteName : c.title;
      ok = await tryAdd({ company: c.title || finalName, emails, role: 'DevOps / Cloud Engineer', market, sourceUrl: c.careers_url || c.website, source: 'remote-companies', speculative: true });
      if (ok) added++;
    }
    processed++;
    progress[slug] = { checkedAt: new Date().toISOString(), found: !!ok, title: c.title };
  });
  try { fs.writeFileSync(progressPath, JSON.stringify(progress, null, 2) + '\n'); } catch {}
  console.log(`remote-companies batch: processed=${processed} added=${added}`);
  return added;
}

// ---------- main ----------

async function main() {
  const existing = readJson(OUT, []);
  const contacts = [...existing];
  const applied = readJson(APPLIED_LOG, []);
  const appliedEmails = new Set(applied.map(x => norm(x.email)));
  const appliedCompanies = new Set(applied.map(x => norm(x.company)));
  const supp = new Set();
  for (const f of SUPP_FILES) for (const s of readJson(f, [])) supp.add(norm(s.email));
  const knownEmails = new Set([...existing.map(x => norm(x.email)), ...appliedEmails, ...supp]);
  const companySet = new Set([...existing.map(x => norm(x.company)), ...appliedCompanies]);
  const stats = { staticAdded: 0, hnAdded: 0, jobicyAdded: 0, remotiveAdded: 0, greenhouseAdded: 0, remoteListAdded: 0 };

  async function tryAdd({ company, emails, role, market, sourceUrl, source, speculative }) {
    const cleanCompany = String(company || '').replace(/\s+/g, ' ').trim().slice(0, 70);
    if (!cleanCompany || cleanCompany.length < 2) return false;
    if (companySet.has(norm(cleanCompany))) return false;
    const sourceHost = (() => { try { return new URL(sourceUrl).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const cands = [...new Set((emails || []).map(norm))].filter(e => e && !knownEmails.has(e) && !JUNK_LOCAL.test(e.split('@')[0]));
    if (!cands.length) return false;
    cands.sort((a, b) => emailScore(a, sourceHost) - emailScore(b, sourceHost));
    let picked = null;
    for (const e of cands.slice(0, 6)) { if (await validDomain(e)) { picked = e; break; } }
    if (!picked) return false;
    if (companySet.has(norm(cleanCompany))) return false;
    const entry = {
      company: cleanCompany, market: market || 'Europe', role: role || 'DevOps / Cloud Engineer',
      resume: MARKET_RESUME[market] || MARKET_RESUME.Europe, email: picked, source_url: sourceUrl || '',
      found_at: new Date().toISOString(), source: source || 'unknown',
    };
    if (speculative) entry.speculative = true;
    contacts.push(entry);
    companySet.add(norm(cleanCompany));
    knownEmails.add(picked);
    console.log(`FOUND [${source}] ${cleanCompany} <${picked}> (${role})`);
    return true;
  }

  // 1) Static curated companies (kept as fallback / known live roles)
  for (const c of COMPANIES) {
    if (process.env.SKIP_STATIC === '1') break;
    if (companySet.has(norm(c.company))) continue;
    let emails = [];
    const seenUrls = new Set();
    for (const startUrl of c.urls) {
      try {
        const page = await fetchPage(startUrl);
        if (seenUrls.has(page.finalUrl)) continue;
        seenUrls.add(page.finalUrl);
        emails.push(...emailsFrom(page.html, page.text).map(e => ({ e, src: page.finalUrl })));
        for (const link of contactLinks(page.html, page.finalUrl)) {
          if (seenUrls.has(link)) continue;
          seenUrls.add(link);
          try {
            const p = await fetchPage(link);
            emails.push(...emailsFrom(p.html, p.text).map(e => ({ e, src: p.finalUrl })));
          } catch {}
        }
      } catch (err) {
        console.log(`fetch fail ${c.company} ${startUrl}: ${err.message}`);
      }
    }
    const compDomain = (() => { try { return new URL(c.urls[c.urls.length - 1]).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const srcByEmail = new Map();
    for (const x of emails) if (!srcByEmail.has(x.e)) srcByEmail.set(x.e, x.src);
    const ok = await tryAdd({
      company: c.company, emails: [...srcByEmail.keys()], role: c.role, market: c.market,
      sourceUrl: srcByEmail.values().next().value || c.urls[0], source: 'static-companies', speculative: false,
    });
    if (ok) stats.staticAdded++;
  }

  // 2) Dynamic sources
  stats.hnAdded = await sourceHN(tryAdd);
  stats.jobicyAdded = await sourceJobicy(tryAdd);
  stats.remotiveAdded = await sourceRemotive(tryAdd);
  stats.remoteListAdded = await sourceRemoteList(tryAdd, companySet);
  stats.greenhouseAdded = await sourceGreenhouse(tryAdd, companySet);

  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(contacts, null, 2) + '\n');
  console.log(JSON.stringify({ totalContacts: contacts.length, ...stats }, null, 2));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
