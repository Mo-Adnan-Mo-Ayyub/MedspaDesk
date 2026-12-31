#!/usr/bin/env python3
"""
Portal auto-submitter (guest-apply forms only).

For each READY-TO-SUBMIT row in career/portal-queue.csv (up to --limit):
  open listing -> follow external Apply link if present -> detect:
    * login wall (password field)      -> NEEDS-LOGIN (your account click required)
    * CAPTCHA (recaptcha/hcaptcha)     -> CAPTCHA-BLOCKED (solve manually in pack queue)
    * guest form                       -> fill name/email/phone/LinkedIn/website,
                                          upload resume PDF, paste tailored cover letter, submit
  screenshot + CSV log per attempt (career/portal-submissions-log.csv).

Never asks for passwords, never bypasses CAPTCHAs, never creates accounts.
LinkedIn/Indeed/Naukri-style login-walled portals are logged NEEDS-LOGIN.
Usage: python scripts/jobs/portal-submit.py --limit 10 [--headed]
"""
import argparse
import csv
import re
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CAREER = ROOT / "career"
QUEUE = CAREER / "portal-queue.csv"
LOG = CAREER / "portal-submissions-log.csv"
SHOTS = CAREER / "portal-shots"
PROFILE = CAREER / "profile.json"


def read_profile():
    import json
    return json.loads(PROFILE.read_text(encoding="utf-8"))


def cover_letter_from_pack(pack_path):
    text = Path(pack_path).read_text(encoding="utf-8")
    m = re.search(r"## Cover letter \(tailored\)\n(.*?)\n## Screening answers", text, re.S)
    letter = (m.group(1).strip() if m else text)[:4000]
    return letter


def append_log(row):
    exists = LOG.exists()
    with LOG.open("a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=["at", "company", "title", "url", "result", "detail"])
        if not exists:
            w.writeheader()
        w.writerow(row)


async def visible_confirmation(page):
    """Return matched confirmation phrase from VISIBLE page text only (avoids hidden scripts/strings)."""
    try:
        text = (await page.locator("body").inner_text(timeout=3000)).lower()
    except Exception:
        return ""
    for phrase in ("thank you for applying", "thanks for applying", "application received",
                   "application submitted", "submitted successfully", "successfully submitted",
                   "we have received your application", "your application has been"):
        if phrase in text:
            return phrase
    return ""


async def try_fill(page, selector_list, value):
    for sel in selector_list:
        try:
            loc = page.locator(sel).first
            if await loc.is_visible(timeout=1200):
                await loc.fill(value)
                return True
        except Exception:
            continue
    return False


async def attempt(page, row, profile, headed=False, manual_wait=0):
    url = row["url"]
    await page.goto(url, wait_until="domcontentloaded", timeout=45000)
    await page.wait_for_timeout(2500)
    # Click the Apply button (RemoteOK buttons often have no direct href), then handle external form
    try:
        before_url = page.url
        btn = page.locator("a:has-text('Apply now'), button:has-text('Apply now'), a:has-text('Apply for this job'), a:has-text('Apply')").first
        if await btn.is_visible(timeout=2000):
            href = await btn.get_attribute("href")
            await btn.click(timeout=8000)
            await page.wait_for_timeout(4000)
            if page.url == before_url and href and href.startswith("http") and "remoteok.com" not in href:
                await page.goto(href, wait_until="domcontentloaded", timeout=45000)
                await page.wait_for_timeout(3000)
    except Exception:
        pass

    html = (await page.content()).lower()
    if 'type="password"' in html or "sign in to apply" in html or "log in to apply" in html:
        return "NEEDS-LOGIN", "login wall detected — submit this one manually (pack ready)"
    # NOTE: invisible captcha scripts are present on most ATS pages; only a VISIBLE
    # captcha widget blocks submission (checked after filling, below).

    pack_path = CAREER / row.get("pack_file", "")
    letter = cover_letter_from_pack(pack_path) if pack_path.exists() else ""
    filled = []
    if await try_fill(page, ["input[name*='name' i]", "input[autocomplete='name']", "input[id*='name' i]", "input[placeholder*='name' i]"], profile.get("name", "")):
        filled.append("name")
    if await try_fill(page, ["input[type='email']", "input[name*='email' i]", "input[autocomplete='email']"], profile.get("email", "")):
        filled.append("email")
    if await try_fill(page, ["input[type='tel']", "input[name*='phone' i]", "input[autocomplete='tel']"], profile.get("phone", "")):
        filled.append("phone")
    if await try_fill(page, ["input[name*='linkedin' i]", "input[placeholder*='linkedin' i]"], f"https://{profile.get('linkedin', '')}"):
        filled.append("linkedin")
    if await try_fill(page, ["input[name*='website' i]", "input[name*='portfolio' i]", "input[placeholder*='github' i]"], f"https://{profile.get('github', '')}"):
        filled.append("website")

    resume_path = CAREER / "resumes" / row.get("resume_variant", "eu-remote-devops.pdf")
    uploaded = False
    try:
        fsel = page.locator("input[type='file']").first
        if await fsel.is_visible(timeout=1200) and resume_path.exists():
            await fsel.set_input_files(str(resume_path))
            uploaded = True
            filled.append("resume")
    except Exception:
        pass

    has_letter_area = False
    try:
        ta = page.locator("textarea").first
        if await ta.is_visible(timeout=1200):
            await ta.fill(letter)
            has_letter_area = True
            filled.append("cover-letter")
    except Exception:
        pass

    if not ("email" in filled and "name" in filled):
        return "FORM-NOT-FOUND", f"no guest form detected (filled={','.join(filled) or 'none'})"

    # Visible captcha check (filled form stays on screen for manual finish if blocked)
    try:
        cap = page.locator("iframe[src*='recaptcha'], iframe[src*='hcaptcha'], .h-captcha, .g-recaptcha")
        n = await cap.count()
        for i in range(min(n, 3)):
            bb = await cap.nth(i).bounding_box()
            if bb and bb["width"] > 10 and bb["height"] > 10:
                if headed and manual_wait > 0:
                    print(f"MANUAL ACTION NEEDED: solve the CAPTCHA and submit within {manual_wait}s (form is pre-filled) ...", flush=True)
                    deadline = time.time() + manual_wait
                    while time.time() < deadline:
                        await page.wait_for_timeout(2000)
                        try:
                            body = (await page.content()).lower()
                        except Exception:
                            break
                        if await visible_confirmation(page):
                            return "SUBMITTED", f"manual completion after captcha (filled={','.join(filled)} resume={uploaded})"
                    return "CAPTCHA-BLOCKED", f"manual wait elapsed (filled={','.join(filled)} resume={uploaded})"
                return "CAPTCHA-BLOCKED", f"visible captcha widget (filled={','.join(filled)} resume={uploaded}) - solve manually in headed mode (--headed --retry-blocked --manual-wait 180), form is pre-filled in screenshot"
    except Exception:
        pass

    btn = page.locator("button[type='submit'], input[type='submit'], button:has-text('Submit'), button:has-text('Apply'), a:has-text('Submit application')").first
    if not await btn.is_visible(timeout=1500):
        return "NO-SUBMIT-BUTTON", f"filled={','.join(filled)} letter={'yes' if has_letter_area else 'no'} resume={uploaded} — manual submit needed"
    before_click_url = page.url
    await btn.click(timeout=10000)
    await page.wait_for_timeout(3500)
    confirm = await visible_confirmation(page)
    if confirm:
        return "SUBMITTED", f"confirmation='{confirm}' filled={','.join(filled)} resume={uploaded} letter={'yes' if has_letter_area else 'no'}"
    return "SUBMIT-UNCERTAIN", f"clicked submit (url {before_click_url} -> {page.url}); filled={','.join(filled)} resume={uploaded} — verify in portal account"


async def main_async(limit, headed, retry_blocked=False, retry_days=3, manual_wait=0):
    from playwright.async_api import async_playwright

    profile = read_profile()
    SHOTS.mkdir(parents=True, exist_ok=True)
    rows = []
    if QUEUE.exists():
        with QUEUE.open(newline="", encoding="utf-8") as f:
            rows = [r for r in csv.DictReader(f) if r.get("status") == "READY-TO-SUBMIT"]
    # Only permanent outcomes (SUBMITTED / SUBMIT-UNCERTAIN) are skipped forever.
    # Blocked/login/form-not-found results are retried:
    #   - immediately with --retry-blocked
    #   - automatically once older than --retry-days (default 3 days)
    #   - ERROR results retry on the next run
    latest = {}
    if LOG.exists():
        with LOG.open(newline="", encoding="utf-8") as f:
            for r in csv.DictReader(f):
                if r.get("url"):
                    latest[r["url"]] = r
    now = datetime.utcnow()

    def skip_url(url):
        r = latest.get(url)
        if not r:
            return False
        res = r.get("result", "")
        if res in ("SUBMITTED", "SUBMIT-UNCERTAIN"):
            return True
        if res == "ERROR":
            return False
        if retry_blocked or headed:
            return False
        try:
            age_days = (now - datetime.strptime(r.get("at", "")[:19], "%Y-%m-%dT%H:%M:%S")).total_seconds() / 86400
        except Exception:
            age_days = 999
        return age_days < retry_days

    todo = [r for r in rows if not skip_url(r.get("url", ""))][:limit]
    print(f"portal queue ready={len(rows)} attempting={len(todo)} (retry_blocked={retry_blocked}, retry_days={retry_days}, headed={headed})")
    counts = {}
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=not headed)
        page = await browser.new_page(viewport={"width": 1280, "height": 900})
        await page.set_extra_http_headers({"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"})
        for row in todo:
            company = row.get("company", "")
            try:
                result, detail = await attempt(page, row, profile, headed=headed, manual_wait=manual_wait)
            except Exception as e:
                result, detail = "ERROR", str(e)[:200]
            counts[result] = counts.get(result, 0) + 1
            shot = SHOTS / f"{datetime.now().strftime('%Y%m%d-%H%M%S')}-{re.sub(r'[^a-z0-9]+', '-', company.lower())[:30]}.png"
            try:
                await page.screenshot(path=str(shot))
            except Exception:
                pass
            append_log({
                "at": datetime.utcnow().isoformat() + "Z", "company": company,
                "title": row.get("title", ""), "url": row.get("url", ""),
                "result": result, "detail": f"{detail} | shot={shot.name}",
            })
            print(f"{result} | {company} | {detail}")
            await page.wait_for_timeout(4000)
        await browser.close()
    print("counts:", counts)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=10)
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--retry-blocked", action="store_true", help="retry CAPTCHA-BLOCKED/NEEDS-LOGIN/FORM-NOT-FOUND URLs immediately")
    ap.add_argument("--retry-days", type=int, default=3, help="auto-retry blocked URLs after this many days")
    ap.add_argument("--manual-wait", type=int, default=0, help="headed mode: seconds to wait for manual CAPTCHA solve + submit")
    args = ap.parse_args()
    import asyncio
    asyncio.run(main_async(args.limit, args.headed, args.retry_blocked, args.retry_days, args.manual_wait))


if __name__ == "__main__":
    main()
