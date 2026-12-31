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
LOC_OK = re.compile(r"worldwide|remote|asia|europe|emea|india|global|apac|middle east", re.I)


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
    PACKS.mkdir(parents=True, exist_ok=True)
    found = []

    # RemoteOK (free public API, no key)
    try:
        data = fetch_json("https://remoteok.com/api")
        for item in data[1:] if isinstance(data, list) and data else []:
            title = item.get("position") or ""
            tags = item.get("tags") or []
            hay = title + " " + " ".join(tags)
            if not KEYWORD.search(hay):
                continue
            # Title must be a DevOps/Cloud-family role (avoids Salesforce/product-specific mismatches)
            if not re.search(r"devops|cloud|platform|sre|site reliability|infrastructure", title, re.I):
                continue
            loc = item.get("location") or ""
            if loc and not LOC_OK.search(loc):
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

    # Remotive (free public API, no key)
    try:
        data = fetch_json("https://remotive.io/api/remote-jobs?search=devops%20cloud&limit=40")
        for job in data.get("jobs", []):
            title = job.get("title") or ""
            tags = job.get("tags") or []
            if not KEYWORD.search(title + " " + " ".join(tags)):
                continue
            loc = job.get("candidate_required_location") or ""
            if loc and not LOC_OK.search(loc):
                continue
            url = job.get("url") or ""
            if url and url not in seen:
                found.append({
                    "portal": "Remotive", "company": job.get("company_name") or "Unknown",
                    "title": title, "location": loc or "Worldwide (Remotive)",
                    "url": url, "tags": tags,
                })
    except Exception as e:
        print("Remotive fetch failed:", e)

    # --- ATS-direct boards (public APIs; apply pages are real guest forms) ---
    ATS_BOARDS = [
        ("greenhouse", "distantjob"), ("greenhouse", "cyware"), ("greenhouse", "clara"),
        ("greenhouse", "dropzoneai"), ("greenhouse", "capitaltg"), ("greenhouse", "tomorrow"),
        ("greenhouse", "infuse"), ("greenhouse", "particle41llc"), ("greenhouse", "fundraiseup"),
        ("lever", "Zadara"), ("lever", "capitalsolutionsgroup"), ("lever", "lingarogroup"),
        ("lever", "synergyecp"), ("lever", "h1"), ("lever", "dnb"), ("lever", "odaseva"),
        ("lever", "innovativesol-2"), ("lever", "innocraft"), ("lever", "infinitepl"),
        ("ashby", "analog"), ("ashby", "onramp"), ("ashby", "mindrobotics"), ("ashby", "9fin"),
        ("ashby", "code-metal"), ("ashby", "namespace"), ("ashby", "equal1"), ("ashby", "everops"), ("ashby", "klue"),
        ("workable", "european-dynamics"), ("workable", "d2b-1"), ("workable", "robustagroup"),
        ("workable", "batgroup"), ("workable", "lago-1"), ("workable", "pavago"),
        ("workable", "fpmarkets"), ("workable", "99brightminds"), ("workable", "chooch"),
    ]
    SENIOR = re.compile(r"senior|staff|principal|lead|manager|head of", re.I)
    US_ONLY = re.compile(r"us only|usa only|united states only|u\.s\. only|security clearance|must be eligible to work in the (us|usa|united)", re.I)

    def ats_ok(title, loc):
        if not re.search(r"devops|cloud|platform|sre|site reliability|infrastructure", title, re.I):
            return False
        if SENIOR.search(title):
            return False
        if loc and US_ONLY.search(loc):
            return False
        return True

    for kind, token in ATS_BOARDS:
        try:
            if kind == "greenhouse":
                jobs = fetch_json(f"https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=false").get("jobs", [])
                for j in jobs:
                    title = j.get("title") or ""
                    loc = ((j.get("location") or {}).get("name") or "")
                    url = j.get("absolute_url") or ""
                    if url and url not in seen and ats_ok(title, loc):
                        found.append({"portal": f"ATS-Greenhouse:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
            elif kind == "lever":
                jobs = fetch_json(f"https://api.lever.co/v0/postings/{token}?mode=json")
                for j in jobs if isinstance(jobs, list) else []:
                    title = j.get("text") or ""
                    cats = j.get("categories") or {}
                    loc = cats.get("location") or ""
                    url = j.get("applyUrl") or j.get("hostedUrl") or ""
                    if url and url not in seen and ats_ok(title, loc):
                        found.append({"portal": f"ATS-Lever:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
            elif kind == "ashby":
                import urllib.parse
                jobs = fetch_json(f"https://api.ashbyhq.com/posting-api/job-board/{urllib.parse.quote(token)}").get("jobs", [])
                for j in jobs:
                    title = j.get("title") or ""
                    loc = j.get("location") or ""
                    url = j.get("applyUrl") or j.get("jobUrl") or ""
                    if url and url not in seen and ats_ok(title, loc):
                        found.append({"portal": f"ATS-Ashby:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
            elif kind == "workable":
                data = fetch_json(f"https://apply.workable.com/api/v1/accounts/{token}/jobs?state=published")
                for j in (data.get("jobs") or []) if isinstance(data, dict) else []:
                    title = j.get("title") or ""
                    loc_obj = j.get("location") or {}
                    loc = loc_obj.get("country") or loc_obj.get("city") or ""
                    if j.get("telecommuting"):
                        loc = (loc + " Remote").strip()
                    url = j.get("url") or f"https://apply.workable.com/{token}/j/{j.get('shortcode','')}/apply/"
                    if url and url not in seen and ats_ok(title, loc):
                        found.append({"portal": f"ATS-Workable:{token}", "company": token, "title": title,
                                      "location": loc or "Remote", "url": url, "tags": []})
        except Exception as e:
            print(f"ATS {kind}:{token} failed:", str(e)[:120])

    found = found[:50]
    new_rows = 0
    for f in found:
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
        seen.add(f["url"])
        new_rows += 1
        print(f"PACK {f['company']} — {f['title']} [{resume}]")

    CAREER.mkdir(parents=True, exist_ok=True)
    with QUEUE.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["date_found", "portal", "company", "title", "location", "url", "resume_variant", "pack_file", "status"])
        w.writeheader()
        w.writerows(rows)
    print(json.dumps({"newPacks": new_rows, "totalQueue": len(rows)}, indent=2))


if __name__ == "__main__":
    main()
