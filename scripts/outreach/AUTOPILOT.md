# MedspaDesk Outreach Autopilot (cloud, runs when your PC is off)

## What actually runs automatically
Cloud workflow: `.github/workflows/autopilot.yml` (GitHub Actions, Ubuntu runner, every 15 minutes).
It does **not** depend on your computer, local Python/Node process, or local internet connection.

Every 15 min:
1. **Gmail monitoring** (when OAuth secrets are set): reads replies to sent outreach, automatically suppresses opt-outs ("stop", "no thanks", "not interested", "unsubscribe") and bounces, logs interested replies to `state/outreach-replies.json`.
2. **Verified-only research** (once daily, 9 AM ET): fetches published med-spa sites, extracts only emails actually published on the page, validates domain MX, requires med-spa evidence, dedupes against all sent/suppressed contacts, and builds personalized emails. No guessing, no placeholders, no form submits.
3. **Staggered sending**: max 2 emails per 15-min run, 10-min minimum spacing, US business hours Mon–Fri 8 AM–5 PM ET, daily caps (12 new + 8 follow-ups).
4. **Follow-ups**: Day 3, 5, 8 only for non-repliers with no opt-out/bounce.
5. **State persistence**: commits `scripts/outreach/state/` back to GitHub `main` so logs, suppression, replies, and discovered leads survive every run. These commits also keep the repo active so GitHub does not disable scheduled workflows.

## Secrets to add in GitHub (one-time; never paste in chat)
Go to `https://github.com/Mo-Adnan-Mo-Ayyub/MedspaDesk/settings/secrets/actions` → **New repository secret**:

| Secret | Value | Required |
|---|---|---|
| `BREVO_API_KEY` | your Brevo API key (same as `.env.local`) | **Yes** |
| `BREVO_SENDER_EMAIL` | `moadnanmoayyub@gmail.com` | **Yes** |
| `BREVO_SENDER_NAME` | `Adnan \| MedspaDesk` | Yes |
| `BREVO_REPLY_TO` | `moadnanmoayyub@gmail.com` | Recommended |
| `GMAIL_CLIENT_ID` | Google Cloud OAuth Desktop client ID | For auto opt-out/reply detection |
| `GMAIL_CLIENT_SECRET` | Google Cloud OAuth Desktop client secret | For auto opt-out/reply detection |
| `GMAIL_REFRESH_TOKEN` | generated with `node scripts/outreach/gmail-auth.mjs` | For auto opt-out/reply detection |
| `SERPER_API_KEY` | optional Serper.dev key for expanding city search discovery | Optional |

**Without Gmail secrets:** the autopilot still sends and researches, but it cannot see Gmail replies/opt-outs — you would need to forward opt-outs so they can be suppressed. Add Gmail secrets to make opt-out handling truly automatic.

### Generate Gmail refresh token
1. Google Cloud Console → enable **Gmail API**.
2. OAuth consent screen → External → add `moadnanmoayyub@gmail.com` as a **Test user**.
3. Credentials → Create Credentials → **OAuth client ID** → **Desktop app**.
4. Put `GMAIL_CLIENT_ID` and `GMAIL_CLIENT_SECRET` into `.env.local`.
5. Run `node scripts/outreach/gmail-auth.mjs`, open the URL, approve, paste the code.
6. Add the three printed values to GitHub Secrets.

## Local PC sync (optional, no admin needed)
`AppData\Roaming\Microsoft\Windows\Start Menu\Programs\Startup\MedspaDesk-CloudSync.cmd` runs `cloud-sync.mjs` at logon, pushing local sends into `scripts/outreach/state/outreach-log.json` on GitHub so the cloud never duplicates them.
If the PC goes down mid-batch, cloud autopilot picks up queued leads older than 30 minutes automatically.

## Verify it works
- GitHub → Actions → **MedspaDesk autopilot** → "Run workflow" (manual test).
- Or locally (no sends): `node scripts/outreach/autopilot.mjs --dry-run`
- Counts/status: `node scripts/outreach/brevo-send.mjs --template report`
- Tracked state: `scripts/outreach/state/` (`outreach-log.json`, `outreach-suppression.json`, `outreach-replies.json`, `master-queue.json`, `daily-counts.json`, `research-seeds.json`).

## Deliverability & legal guardrails
- Verified public emails only; every send includes `Reply "stop" and I won't email again.`
- CAN-SPAM: include a valid physical postal address in future copy if you want strict compliance (tell me your business address and I'll add it).
- Staggered, capped sending protects sender reputation. Do not raise caps or blast lists.
- **What still needs you:** responding fast to interested prospects in Gmail and closing demos / $199 pilots. Autopilot does not pretend to book appointments or send fake auto-confirmations.

## Warm-call playbook (recommended next step)
Email opens are a real interest signal: Brevo shows 35 delivered, ~15 unique opens, 2 soft bounces (suppressed), 0 spam complaints. Zero replies after ~35 emails is a message/channel-fit problem, not a deliverability block — so call the warmest clinics first.

- `scripts/outreach/warm-call-list.csv` — clinics that opened our email, with verified public phone numbers, sorted by score (11 leads).
- `scripts/outreach/call-list.csv` — all 55 verified public-phone leads, owner-named first, with a 20-second personalized script.
- Script (20 seconds, no pressure): "Hi [First name], this is Adnan with MedspaDesk — you opened my note about after-hours booking requests at [Clinic]. I built a small helper that answers FAQs, takes name/phone/service/time and alerts your front desk — you confirm every slot. I'm offering a free 30-day setup to show what it catches. Would Tuesday be a bad time to send a 30-second preview?"
- Log every call outcome in `data/outreach-log.json` (or tell me and I'll log it), and never call or text a clinic that replied "stop".

## Note on "thousands of clinics"
Research today is seeded with ~50 published clinic sites and expands via internal contact pages + optional `SERPER_API_KEY` city searches. To scale safely to thousands of verified clinics, add a Serper/Places API key and keep the daily caps; volume without verified contacts and reply monitoring is what gets domains flagged.
