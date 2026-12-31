#!/usr/bin/env python3
"""
Daily portal research (zero budget): pulls live DevOps/Cloud remote jobs from
public APIs (RemoteOK + Remotive, no keys), filters for locations India can
serve remotely, dedupes against career/portal-queue.csv, and writes a ready-to-submit
pack per new listing (tailored cover letter + screening answers + resume variant)
into career/portal-packs/. Portal submissions that need an account/CAPTCHA are
one-click for the owner; email-apply listings are handled by send-applications.mjs.
"""
import csv
import json
import os
import re
import urllib.request
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CAREER = ROOT / "career"
QUEUE = CAREER / "portal-queue.csv"
PACKS = CAREER / "portal-packs"
PROFILE = CAREER / "profile.json"

KEYWORD = re.compile(r"devops|cloud|aws|azure|terraform|sre|platform|infrastructure", re.I)
TARGET_LOC = re.compile(
    r"worldwide|anywhere|global|emea|europe|european|\basia\b|apac|india|singapore|uae|dubai|abu\s+dhabi|"
    r"united\s+arab|middle\s+east|\bgcc\b|\bgulf\b|germany|netherlands|poland|portugal|spain|united\s+kingdom|"
    r"\buk\b|ireland|estonia|lithuania|latvia|france|sweden|denmark|finland|switzerland|austria|belgium|czech|"
    r"romania|bulgaria|serbia|croatia|greece|hungary|slovakia|slovenia|malaysia|indonesia|philippines|vietnam|"
    r"thailand|japan|australia|new\s+zealand|berlin|london|amsterdam|dublin|lisbon|warsaw|madrid|barcelona|paris|"
    r"stockholm|munich|bangalore|bengaluru|hyderabad|pune|mumbai|delhi|chennai|gurgaon|gurugram|noida|"
    r"athens|thessaloniki|brussels|vienna|prague|budapest|bucharest|sofia|belgrade|zagreb|tallinn|riga|vilnius|"
    r"helsinki|oslo|copenhagen|zurich|geneva|milan|rome|turin|north\s+macedonia|albania|bosnia|montenegro",
    re.I,
)
US_ABBREV = re.compile(r"(^|[^A-Za-z])U\.?S\.?A?($|[^A-Za-z])")
US_STATE = re.compile(
    r",\s*(?:AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|"
    r"MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY)\b"
)
NON_TARGET_LOC = re.compile(
    r"united\s+states|\bnorth\s+america\b|\bcanada\b|\busa?\b|brazil|mexico|argentina|colombia|costa\s+rica|"
    r"venezuela|peru|chile|honduras|jamaica|ecuador|uruguay|paraguay|bolivia|guatemala|panama|dominican|"
    r"latam|latin\s+america|south\s+africa|kenya|nigeria|ghana|ethiopia|egypt|morocco|tunisia|algeria|"
    r"jordan|lebanon|iraq|iran|pakistan|bangladesh|sri\s+lanka|nepal|china|hong\s+kong|taiwan|korea|"
    r"russia|ukraine|belarus|turkey|"
    r"\b(?:new\s+york|san\s+francisco|seattle|austin|boston|chicago|los\s+angeles|denver|atlanta|palo\s+alto|"
    r"mountain\s+view|sunnyvale|menlo\s+park|washington,?\s*d\.?c\.?|nyc|bay\s+area|reston|mclean|linthicum|"
    r"ft\.?\s+meade|fort\s+meade|sterling,\s*va|arlington,\s*va|salt\s+lake|dallas|houston|phoenix|"
    r"philadelphia|toronto|vancouver|pittsburgh|charlotte|raleigh|nashville|portland|san\s+diego|san\s+jose)\b",
    re.I,
)
OFFICE_LOC = re.compile(r"\bon-?site\b|\bhybrid\b|\boffice\s+based\b|\bin[- ]office\b", re.I)
ROLE_OK = re.compile(
    r"devops|dev\s*ops|site\s+reliability|\bsre\b|"
    r"(?:cloud|platform|infrastructure|kubernetes|k8s|linux|systems?|terraform)\s+(?:[\w/+&-]+\s+){0,3}"
    r"(?:engineer|engineering|administrator|admin|ops|operations|architect|automation)|"
    r"(?:engineer|administrator|admin|architect)\s*[-/,]?\s*(?:cloud|platform|infrastructure|kubernetes|k8s|aws|azure|gcp|linux)|"
    r"sysadmin|system\s?admin",
    re.I,
)
BAD_TITLE = re.compile(
    r"salesforce|power\s*platform|power\s*apps|power\s*bi|smart\s+manufacturing|security|secops|penetration|"
    r"pentest|solutions?\s+(?:engineer|architect|consultant)|implementation|consultant|recruit|marketing|"
    r"demand\s+gen|outreach|seo\b|business\s+development|\bsales\b|account\s+executive|customer\s+success|"
    r"support|helpdesk|help\s+desk|technician|services?\s+engineer|field\s+engineer|"
    r"product\s+manager|project\s+manager|program\s+manager|"
    r"data\s+engineer|data\s+platform|data\s+infrastructure|data\s*/\s*ai|\bai\b|\bllm\b|machine\s+learning|\bml\b|"
    r"genai|agent|android|\bios\b|frontend|front-end|backend|full[- ]stack|mobile|civil|estimator|construction|"
    r"analyst|designer|specialist|coordinator|developer|\bjava\b|software\s+engineer|programmer|"
    r"intern\b|graduate|trainee|devrel|developer\s+advocate|\bqa\b|test\s+engineer|business\s+analyst|presales|"
    r"pre-sales|\bsap\b|oracle|servicenow|workday|architect|embedded|kernel|firmware|iot|desktop|mandarin|"
    r"\bit\s+(?:systems|support)|\bbusiness\s+systems\b|distributed\s+systems|\bepic\b|\biris\b",
    re.I,
)
SENIOR = re.compile(
    r"\b(?:senior|sr\.?|staff|principal|lead|head\s+of|manager|director|vp|chief|junior|entry|associate)\b", re.I
)


def role_ok(title):
    t = title or ""
    if not t or not ROLE_OK.search(t):
        return False
    if BAD_TITLE.search(t) or SENIOR.search(t):
        return False
    return True


def loc_ok(loc):
    s = (loc or "").strip()
    if not s:
        return True
    if OFFICE_LOC.search(s):
        return False
    if US_ABBREV.search(s) or US_STATE.search(s) or NON_TARGET_LOC.search(s):
        return False
    return bool(TARGET_LOC.search(s))


def slugify(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")[:70]


def fetch_json(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 CareerResearch/1.0"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.loads(r.read().decode("utf-8", "ignore"))


def load_existing():
    seen = set()
    rows = []
    if QUEUE.exists():
        with QUEUE.open(newline="", encoding="utf-8") as f:
            for row in csv.DictReader(f):
                seen.add(row.get("url", ""))
                rows.append(row)
    return seen, rows


def pick_resume(location):
    loc = (location or "").lower()
    if any(k in loc for k in ["singapore", "asia", "apac", "malaysia", "india", "philippines"]):
        return "singapore-cloud.pdf"
    if any(k in loc for k in ["uae", "dubai", "middle east", "saudi", "qatar"]):
        return "uae-devops.pdf"
    return "eu-remote-devops.pdf"


def main():
    profile = json.loads(PROFILE.read_text(encoding="utf-8")) if PROFILE.exists() else {}
    seen, rows = load_existing()
    # Clean previously harvested READY rows that slipped through old loose filters or duplicate URLs
    filtered_out = 0
    dup_out = 0
    kept_urls = set()
    for row in rows:
        url = row.get("url", "")
        if row.get("status") == "READY-TO-SUBMIT":
            if not (role_ok(row.get("title")) and loc_ok(row.get("location"))):
                row["status"] = "SKIP-FILTERED"
                filtered_out += 1
            elif url in kept_urls:
                row["status"] = "SKIP-DUPLICATE"
                dup_out += 1
            else:
                kept_urls.add(url)
    PACKS.mkdir(parents=True, exist_ok=True)
    found = []

    # RemoteOK (free public API, no key)
    try:
        data = fetch_json("https://remoteok.com/api")
        for item in data[1:] if isinstance(data, list) and data else []:
            title = item.get("position") or ""
            tags = item.get("tags") or []
            if not role_ok(title):
                continue
            loc = item.get("location") or ""
            if not loc_ok(loc):
                continue
            url = item.get("url") or ""
            if url and url not in seen:
                found.append({
                    "portal": "RemoteOK", "company": item.get("company") or "Unknown",
                    "title": title, "location": loc or "Worldwide (RemoteOK)",
                    "url": url, "tags": tags,
                })
    except Exception as e:
        print("RemoteOK fetch failed:", e)

    # Remotive (free public API, no key; moved from remotive.io to remotive.com)
    for q in ["devops", "cloud", "sre", "kubernetes", "aws", "azure"]:
        try:
            data = fetch_json(f"https://remotive.com/api/remote-jobs?search={q}&limit=100")
            for job in data.get("jobs", []):
                title = job.get("title") or ""
                tags = job.get("tags") or []
                if not role_ok(title):
                    continue
                loc = job.get("candidate_required_location") or ""
                if not loc_ok(loc):
                    continue
                url = job.get("url") or ""
                if url and url not in seen:
                    found.append({
                        "portal": "Remotive", "company": job.get("company_name") or "Unknown",
                        "title": title, "location": loc or "Worldwide (Remotive)",
                        "url": url, "tags": tags,
                    })
        except Exception as e:
            print(f"Remotive fetch failed ({q}):", e)

    # --- ATS-direct boards (public APIs; apply pages are real guest forms) ---
    ATS_BOARDS = [
        ("greenhouse", "distantjob"), ("greenhouse", "cyware"), ("greenhouse", "clara"),
        ("greenhouse", "dropzoneai"), ("greenhouse", "capitaltg"), ("greenhouse", "tomorrow"),
        ("greenhouse", "infuse"), ("greenhouse", "particle41llc"), ("greenhouse", "fundraiseup"),
        ("greenhouse", "remotecom"), ("greenhouse", "gitlab"), ("greenhouse", "automattic"),
        ("greenhouse", "zapier"), ("greenhouse", "grafana"), ("greenhouse", "hashicorp"),
        ("greenhouse", "sentry"), ("greenhouse", "elastic"), ("greenhouse", "cloudflare"),
        ("greenhouse", "datadog"), ("greenhouse", "mongodb"), ("greenhouse", "twilio"),
        ("greenhouse", "stripe"), ("greenhouse", "dropbox"), ("greenhouse", "reddit"),
        ("greenhouse", "discord"), ("greenhouse", "figma"), ("greenhouse", "notion"),
        ("greenhouse", "airbnb"), ("greenhouse", "asana"), ("greenhouse", "braze"),
        ("greenhouse", "intercom"), ("greenhouse", "zendesk"), ("greenhouse", "postman"),
        ("greenhouse", "freshworks"), ("greenhouse", "canonical"), ("greenhouse", "doist"),
        ("greenhouse", "buffer"), ("greenhouse", "hotjar"), ("greenhouse", "teamwork"),
        ("greenhouse", "toggl"), ("greenhouse", "pipedrive"), ("greenhouse", "gorgias"),
        ("greenhouse", "matomo"), ("greenhouse", "yoast"), ("greenhouse", "kinsta"),
        ("greenhouse", "wpengine"), ("greenhouse", "wistia"), ("greenhouse", "hubspot"),
        ("greenhouse", "amplitude"), ("greenhouse", "mixpanel"), ("greenhouse", "airtable"),
        ("greenhouse", "retool"), ("greenhouse", "dbtlabs"), ("greenhouse", "fivetran"),
        ("greenhouse", "planetscale"), ("greenhouse", "netlify"), ("greenhouse", "fastly"),
        ("greenhouse", "digitalocean"), ("greenhouse", "consensys"), ("greenhouse", "chainalysis"),
        ("greenhouse", "kraken"), ("greenhouse", "preply"), ("greenhouse", "coursera"),
        ("greenhouse", "udemy"), ("greenhouse", "duolingo"), ("greenhouse", "grammarly"),
        ("greenhouse", "canva"), ("greenhouse", "miro"), ("greenhouse", "clickup"),
        ("greenhouse", "calendly"), ("greenhouse", "typeform"), ("greenhouse", "surveymonkey"),
        ("lever", "Zadara"), ("lever", "capitalsolutionsgroup"), ("lever", "lingarogroup"),
        ("lever", "synergyecp"), ("lever", "h1"), ("lever", "dnb"), ("lever", "odaseva"),
        ("lever", "innovativesol-2"), ("lever", "innocraft"), ("lever", "infinitepl"),
        ("ashby", "analog"), ("ashby", "onramp"), ("ashby", "mindrobotics"), ("ashby", "9fin"),
        ("ashby", "code-metal"), ("ashby", "namespace"), ("ashby", "equal1"), ("ashby", "everops"), ("ashby", "klue"),
        ("ashby", "linear"), ("ashby", "ramp"), ("ashby", "supabase"), ("ashby", "posthog"),
        ("ashby", "neon"), ("ashby", "clerk"), ("ashby", "cal"), ("ashby", "resend"),
        ("workable", "european-dynamics"), ("workable", "d2b-1"), ("workable", "robustagroup"),
        ("workable", "batgroup"), ("workable", "lago-1"), ("workable", "pavago"),
        ("workable", "fpmarkets"), ("workable", "99brightminds"), ("workable", "chooch"),
    ]

    for kind, token in ATS_BOARDS:
        try:
            if kind == "greenhouse":
                jobs = fetch_json(f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=false").get("jobs", [])
                for j in jobs:
                    title = j.get("title") or ""
                    loc = ((j.get("location") or {}).get("name") or "")
                    url = j.get("absolute_url") or ""
                    if url and url not in seen and role_ok(title) and loc_ok(loc):
                        found.append({"portal": f"ATS-Greenhouse:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
            elif kind == "lever":
                jobs = fetch_json(f"https://api.lever.co/v0/postings/{token}?mode=json")
                for j in jobs if isinstance(jobs, list) else []:
                    title = j.get("text") or ""
                    cats = j.get("categories") or {}
                    loc = cats.get("location") or ""
                    url = j.get("applyUrl") or j.get("hostedUrl") or ""
                    if url and url not in seen and role_ok(title) and loc_ok(loc):
                        found.append({"portal": f"ATS-Lever:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
            elif kind == "ashby":
                import urllib.parse
                jobs = fetch_json(f"https://api.ashbyhq.com/posting-api/job-board/{urllib.parse.quote(token)}").get("jobs", [])
                for j in jobs:
                    title = j.get("title") or ""
                    loc = j.get("location") or ""
                    url = j.get("applyUrl") or j.get("jobUrl") or ""
                    if url and url not in seen and role_ok(title) and loc_ok(loc):
                        found.append({"portal": f"ATS-Ashby:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
            elif kind == "workable":
                # Correct public widget endpoint (the old /accounts/{token}/jobs path returns 400 shortcode Required)
                data = fetch_json(f"https://apply.workable.com/api/v1/widget/accounts/{token}?details=true")
                for j in (data.get("jobs") or []) if isinstance(data, dict) else []:
                    title = j.get("title") or ""
                    parts = [x for x in [j.get("city") or "", j.get("state") or "", j.get("country") or ""] if x]
                    loc = ", ".join(dict.fromkeys(parts))
                    if j.get("telecommuting"):
                        loc = (loc + ", Remote").strip(", ")
                    url = j.get("url") or j.get("shortlink") or j.get("application_url") or ""
                    if url and url not in seen and role_ok(title) and loc_ok(loc):
                        found.append({"portal": f"ATS-Workable:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
        except Exception as e:
            print(f"ATS {kind}:{token} failed:", str(e)[:120])

    max_new = int(os.environ.get("PORTAL_MAX_NEW", "120"))
    found = found[:max_new]
    new_rows = 0
    for f in found:
        if f["url"] in seen:
            continue
        seen.add(f["url"])
        resume = pick_resume(f["location"])
        slug = slugify(f"{f['company']}-{f['title']}")
        pack = PACKS / f"{slug}.md"
        kw = ", ".join([t for t in f["tags"] if KEYWORD.search(t)][:6]) or "AWS, Azure, Terraform, CI/CD"
        letter = f"""# {f['title']} — {f['company']}
Portal: {f['portal']} | Location: {f['location']} | Listing: {f['url']}
Resume to attach: {resume}

## Cover letter (tailored)
Dear {f['company']} team,

I am applying for the {f['title']} role. I am a DevOps Engineer with 3 years running production
infrastructure on AWS and Azure, delivered as code with Terraform and CI/CD — matching the core of
this role ({kw}).

Proof points from production:
- Migrated 10+ Azure PostgreSQL databases (Single to Flexible) with minimal downtime, ~40% cost saved.
- Blue-green deployment automation on AWS (Terraform + ALB cutover gated by health checks):
  zero-downtime releases with instant rollback, provisioning time cut ~60%.
- GitLab/Jenkins pipelines for Java microservices: deploy time 25 to 8 minutes.
- Cross-cloud cost optimization framework: ~18% lower spend.
- Founder of Moshyn (AWS cost-optimization SaaS): 13 automated waste detectors, EC2/Docker/PostgreSQL.

Based in Pune, India (IST) — full overlap with APAC/UAE hours, 4–6h daily overlap with EMEA.
AWS SAA-C03 and Azure AZ-104 in progress; production work is my proof today.
Resume attached. I welcome a technical discussion.

{profile.get('name', '[Your name]')}
{profile.get('email', '')} | {profile.get('phone', '')}
LinkedIn: {profile.get('linkedin', '')} | GitHub: {profile.get('github', '')} | {profile.get('site', '')}

## Screening answers (paste as needed)
- Full name: {profile.get('name', '')}
- Email: {profile.get('email', '')}
- Phone: {profile.get('phone', '')}
- Location: {profile.get('location', 'Pune, India (IST)')} — remote, no EU/US work authorization;
  available for contractor/EOR arrangements (Deel/Remote.com/invoice) as the role requires.
- LinkedIn: {profile.get('linkedin', '')}
- GitHub: {profile.get('github', '')}
- Expected compensation: open to discussion based on role scope and location band.
"""
        if not pack.exists():
            pack.write_text(letter, encoding="utf-8")
        rows.append({
            "date_found": str(date.today()), "portal": f["portal"], "company": f["company"],
            "title": f["title"], "location": f["location"], "url": f["url"],
            "resume_variant": resume, "pack_file": f"portal-packs/{pack.name}",
            "status": "READY-TO-SUBMIT",
        })
        new_rows += 1
        print(f"PACK {f['company']} — {f['title']} [{resume}]")

    CAREER.mkdir(parents=True, exist_ok=True)
    with QUEUE.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["date_found", "portal", "company", "title", "location", "url", "resume_variant", "pack_file", "status"])
        w.writeheader()
        w.writerows(rows)
    print(json.dumps({"newPacks": new_rows, "totalQueue": len(rows), "filteredOutExisting": filtered_out, "dedupedExisting": dup_out}, indent=2))


if __name__ == "__main__":
    main()
