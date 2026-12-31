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

const JUNK = new Set(['sentry.io','wixpress.com','googleapis.com','gstatic.com','cloudflare.com','facebook.com','instagram.com','linkedin.com','twitter.com','youtube.com','example.com']);
const FREEMAIL = new Set(['gmail.com','yahoo.com','hotmail.com','outlook.com','aol.com','icloud.com','live.com']);

function readJson(p, f) { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return f; } }
function norm(e) { return (e || '').toLowerCase().trim(); }
const stripHtml = h => h.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'")
  .replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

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
      && !JUNK.has(d) && !/\.(png|jpg|jpeg|gif|svg|webp|js|css|pdf)$/i.test(e) && e.length <= 100;
  });
}

async function fetchPage(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) CareerResearch/1.0' } });
  if (!r.ok) throw new Error(`${r.status}`);
  const html = await r.text();
  return { html, text: stripHtml(html), finalUrl: r.url };
}

function contactLinks(html, base) {
  const out = new Set();
  for (const m of html.matchAll(/href="([^"]+)"/gi)) {
    const href = m[1];
    if (/(contact|career|hiring|jobs|about)/i.test(href) && !/\.(pdf|png|jpg|zip)$/i.test(href)) {
      try { out.add(new URL(href, base).href); } catch {}
    }
  }
  return [...out].slice(0, 4);
}

const mxCache = new Map();
async function validDomain(email) {
  const d = email.split('@')[1];
  if (FREEMAIL.has(d)) return true;
  if (mxCache.has(d)) return mxCache.get(d);
  try { const mx = await dns.resolveMx(d); const ok = mx.length > 0; mxCache.set(d, ok); return ok; }
  catch { mxCache.set(d, false); return false; }
}

async function main() {
  const applied = new Set(readJson(APPLIED_LOG, []).map(x => norm(x.email)));
  const supp = new Set();
  for (const f of SUPP_FILES) for (const s of readJson(f, [])) supp.add(norm(s.email));
  const existing = readJson(OUT, []);
  const known = new Set(existing.map(x => norm(x.email)));

  const contacts = [...existing];
  for (const c of COMPANIES) {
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
    // Prefer hiring-ish inboxes on company domains, then any company-domain email, then others
    const compDomain = (() => { try { return new URL(c.urls[c.urls.length - 1]).hostname.replace(/^www\./, ''); } catch { return ''; } })();
    const rank = (e) => {
      const local = e.split('@')[0]; const dom = e.split('@')[1];
      let s = 50;
      if (dom === compDomain) s -= 30;
      if (/^(careers|hiring|jobs|talent|hr|recruit)/.test(local)) s -= 20;
      if (FREEMAIL.has(dom)) s += 40;
      return s;
    };
    emails.sort((a, b) => rank(a.e) - rank(b.e));
    let picked = null;
    for (const cand of emails) {
      if (known.has(cand.e) || applied.has(cand.e) || supp.has(cand.e)) continue;
      if (await validDomain(cand.e)) { picked = cand; break; }
    }
    if (picked) {
      const entry = {
        company: c.company, market: c.market, role: c.role, resume: c.resume,
        email: picked.e, source_url: picked.src, found_at: new Date().toISOString(),
      };
      contacts.push(entry);
      known.add(picked.e);
      console.log(`FOUND ${c.company} <${picked.e}> (${picked.src})`);
    } else {
      console.log(`NONE ${c.company} (no published MX-valid hiring email found on crawled pages)`);
    }
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(contacts, null, 2) + '\n');
  console.log(JSON.stringify({ totalContacts: contacts.length }, null, 2));
}

main().catch(err => { console.error(err.message || err); process.exit(1); });
