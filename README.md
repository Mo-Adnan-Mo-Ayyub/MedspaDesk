# MedspaDesk

24/7 front-desk assistant for US med spas and aesthetic clinics. It answers FAQs, runs a validated booking-request intake, saves leads to Supabase (with a local file fallback for development), emails/SMS-alerts the clinic, and gives the owner a private dashboard to confirm slots and measure recovered revenue.

**Honest v1:** the assistant captures a *booking request* — it does not invent confirmed calendar slots. The clinic confirms the appointment in the dashboard; Google Calendar write-back and SMS follow-ups activate when those optional credentials are configured.

## Stack

- Next.js 16 (App Router), React 19, Tailwind CSS v4
- Supabase (PostgREST) for persistent `leads` and `clinics` tables
- Resend for instant new-lead email alerts
- Twilio (optional) for staff SMS alerts and consented lead follow-up sequences
- Google Calendar (optional, service account JWT) for event write-back and live slot availability

## Quick start

```bash
npm install
cp .env.example .env.local # fill in values
npm run dev
```

Open `http://localhost:3000`, click **Try the live demo**, type `book`, and complete the intake. Leads appear at `/dashboard`.

Run `npm test` for unit + HTTP smoke tests (see below).

## Environment variables

See `.env.example`. Required for production: `ADMIN_PASSWORD`, `CLINIC_PASSWORD`, `AUTH_SECRET`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `NOTIFY_TO_EMAIL`, `NEXT_PUBLIC_BASE_URL`.

Optional: `NOTIFY_BCC`, `NOTIFY_FROM_EMAIL`, `CLINIC_SCOPE_SLUG`, `TWILIO_*`, `CRON_SECRET`, `GOOGLE_*`.

## Database

Run `supabase-schema.sql` in the Supabase SQL Editor. It is idempotent and safe to re-run; it creates `public.clinics` and adds the multi-tenant, after-hours, SMS-consent, follow-up, and calendar columns to `public.leads`.

## Multi-tenant setup

1. Sign in at `/login` with the admin password.
2. Go to `/clinics` to add/edit each clinic: identity, timezone, schedule, closed dates, services + estimated values, FAQs, booking URL, private alert email / staff SMS number, and optional Google Calendar ID.
3. Go to `/install?clinic=<slug>` and paste the generated snippet into the clinic website:

```html
<script async src="https://your-domain/embed.js" data-clinic="your-clinic-slug" data-color="#047857"></script>
```

Inline mode is also supported (`data-mode="inline"` + `<div data-medspadesk-widget></div>`).

4. Submit a test booking from the clinic website. Confirm the lead shows in `/dashboard` with source `embedded-widget` and that the alert email arrives.

## Private dashboard

`/dashboard` and lead reads/updates (`GET`/`PATCH /api/leads`), CSV export (`/api/leads/export`), `/clinics`, and `/install` are protected by signed `HttpOnly` session cookies. `POST /api/leads` stays public for the widget and is rate-limited per IP.

Dashboard proof metrics: total leads, **after-hours leads captured**, booked/completed, lead-to-booking conversion %, estimated pipeline, confirmed revenue, and **after-hours revenue recovered**. Each lead has status, internal notes, confirmed appointment time, confirmed value, and SMS consent/follow-up stage. Export CSV for weekly reporting.

## Calendar & SMS (activate when ready)

- **Google Calendar:** set `GOOGLE_CALENDAR_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, share the calendar with the service account, and set `googleCalendarId` per clinic if different. Confirming a slot in the dashboard creates a calendar event; cancelling deletes it. `/api/clinic/availability?slug=...&date=YYYY-MM-DD` returns open 30-minute slots using real calendar free/busy plus booked leads.
- **Twilio:** set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM_NUMBER` (A2P 10DLC registered in the US), and optional `SMS_ALERTS_TO`. Only leads who explicitly consent in the chat receive automated SMS. `/api/cron/followups` (protected by `CRON_SECRET`) runs the 5-minute / 2-hour recovery, 24-hour reminder, and post-visit review sequence. `vercel.json` schedules it **once daily** for Vercel Hobby compatibility. This repo also includes `.github/workflows/followups.yml` (every 15 min) — add GitHub repo secrets `APP_BASE_URL` (e.g. `https://medspa-desk.vercel.app`) and `CRON_SECRET` (same value as Vercel) to enable it.

## Tests

`npm test` compiles the pure chat/config logic with TypeScript and runs:
- chat state machine validation (names, US phones, emails, times, SMS consent, greeting/hours intent ordering, multi-clinic config)
- HTTP smoke tests against `npm run start` on a free port: landing page, public clinic config, widget, embed.js, availability API, lead validation, lead capture, auth protection, login, PATCH status/appointment/value, CSV export, cron auth

## Deployment

Deploy to Vercel from GitHub, set the environment variables above, run `supabase-schema.sql`, and point `NEXT_PUBLIC_BASE_URL` at the production URL. Vercel Cron picks up `vercel.json` automatically.

Rotate any credentials that were ever shared in chat.
