# Outreach Status (local + cloud)

Last updated: 2026-12-29 14:58 UTC (Day 2)

## Rules
- **Verified-only contacts**: published public email/phone/evidence. No placeholders, no guessed emails, no form submits without consent.
- Quality-first, staggered sends (10 min spacing), honor opt-outs/bounces, no duplicates.

## Cloud autopilot (survives PC shutdown)
- Workflow: `.github/workflows/autopilot.yml` — GitHub Actions every 15 min on `main`.
- Engine: `scripts/outreach/autopilot.mjs` + `autopilot-research.mjs`.
- State: `scripts/outreach/state/` (tracked in git, committed back by Actions).
- Local sync: `cloud-sync.mjs` + Startup shortcut (no admin) keeps cloud state aware of local sends.
- **Requires GitHub Secrets**: `BREVO_API_KEY`, `BREVO_SENDER_EMAIL`, `BREVO_SENDER_NAME`, `BREVO_REPLY_TO`; optional Gmail OAuth secrets for auto opt-out detection, `SERPER_API_KEY` for expanding research. See `AUTOPILOT.md`.

## Email sends (verified only, logged in data/outreach-log.json)
- Day 1 sent: 22 (12 Miami + 10 Dallas).
- Day 2 new verified batch: 30 leads (`verified-30-batch.json` / `.csv`, Austin/Scottsdale/Atlanta/Charlotte), sending staggered 10 min from 2026-12-29 14:46 UTC.
- Suppressed: `info@theaestheticranch.com` (Aesthetic Ranch "no thanks").
- Replies: 1 opt-out. Positive replies/demos/pilots/revenue: 0.

## Manual IG DMs
- Sent by user 2026-12-29: MS-006 MDW Aesthetics Miami, MS-009 Din Style Aesthetics, MS-020 ProMD Health Miami (`miami-instagram-dms.csv`).

## Verified research lists (no placeholders)
- `miami-master-leads.csv` (25), `dallas-verified-leads.csv` (22), `houston-verified-leads.csv` (10), `verified-30-batch.csv` (30).
- Cloud master queue: `state/master-queue.json` (52 verified unsent at seed time).

## Quick commands
- Report: `node scripts/outreach/brevo-send.mjs --template report`
- Autopilot dry run: `node scripts/outreach/autopilot.mjs --dry-run --no-commit`
- Manual cloud trigger: GitHub → Actions → MedspaDesk autopilot → Run workflow
