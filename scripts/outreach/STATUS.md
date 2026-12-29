# Outreach Status (local)

Last updated: 2026-12-29 (Day 2)

## Rules
- **Verified-only contacts**: published public email/phone/evidence. No placeholders, no guessed emails, no form submits without consent.
- Quality-first, staggered sends (10-12 min spacing), honor opt-outs/bounces, no duplicates.

## Brevo
- API key works after disabling IP restriction in Brevo.
- Sender: `Adnan | MedspaDesk` <moadnanmoayyub@gmail.com> via `.env.local`.
- Test send: SENT `<202612260256.62591740710@smtp-relay.mailin.fr>`.

## Email sends (verified only, logged in data/outreach-log.json)
- Miami: 12 sent (MS-001, MS-002, MS-003, MS-004, MS-007, MS-008, MS-010, MS-011, MS-013, MS-014, MS-016, MS-018).
- Dallas: 3 sent (TX-002, TX-014, TX-008); 7 remaining in staggered run (TX-001, TX-013, TX-006, TX-022, TX-007, TX-017, TX-003).
- Suppressed: `info@theaestheticranch.com` (MS-014, "no thank you").
- Replies: 1 opt-out (Aesthetic Ranch). Positive replies/demos/pilots/revenue: 0.

## Manual IG DMs
- Sent by user 2026-12-29: MS-006 MDW Aesthetics Miami (@mdwaestheticsmiami), MS-009 Din Style Aesthetics (@dinstylemiami), MS-020 ProMD Health Miami (@promdmiami).
- Copy + links: `miami-instagram-dms.csv`.

## Verified research lists (no placeholders)
- `miami-master-leads.csv` (25 verified)
- `dallas-verified-leads.csv` / `dallas-master-leads.csv` (22 verified)
- `houston-verified-leads.csv` / `houston-master-leads.csv` (10 verified)
- Send queues: `miami-queue.json`, `dallas-queue.json`

## Follow-ups
- Only touch non-repliers with no opt-out/bounce; messages prepared in `miami-followup-plan.csv`.
- Send report: `node scripts/outreach/brevo-send.mjs --template report`
- Suppress: `node scripts/outreach/brevo-send.mjs --template suppress --email someone@example.com`
