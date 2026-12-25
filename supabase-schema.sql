-- Run this in Supabase SQL Editor. Safe to re-run (idempotent).
-- Creates the multi-tenant clinics table and upgrades the existing leads table.

create table if not exists public.clinics (
  slug text primary key,
  name text not null,
  city text,
  active boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id text primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  status text not null default 'new',
  name text not null,
  phone text not null,
  email text,
  service text not null,
  preferred_time text,
  notes text,
  source text,
  estimated_value integer not null default 0,
  confirmed_value integer not null default 0,
  internal_notes text,
  transcript jsonb not null default '[]'::jsonb
);

-- New columns for multi-tenant tracking, ROI proof, SMS consent/follow-ups, and calendar write-back
alter table public.leads add column if not exists clinic_slug text not null default 'glow-aesthetics-demo';
alter table public.leads add column if not exists after_hours boolean not null default false;
alter table public.leads add column if not exists sms_consent boolean not null default false;
alter table public.leads add column if not exists appointment_at timestamptz;
alter table public.leads add column if not exists calendar_event_id text;
alter table public.leads add column if not exists followup_stage text not null default 'none';
alter table public.leads add column if not exists followup_next_at timestamptz;
alter table public.leads add column if not exists followup_log jsonb not null default '[]'::jsonb;

create index if not exists leads_created_at_idx on public.leads (created_at desc);
create index if not exists leads_status_idx on public.leads (status);
create index if not exists leads_clinic_slug_idx on public.leads (clinic_slug);
create index if not exists leads_followup_next_at_idx on public.leads (followup_next_at);
create index if not exists clinics_active_idx on public.clinics (active);

create or replace function public.set_updated_at()
returns trigger as $$
begin
  new.updated_at = now();
  return new;
end;
$$ language plpgsql;

drop trigger if exists set_leads_updated_at on public.leads;
create trigger set_leads_updated_at
before update on public.leads
for each row execute function public.set_updated_at();

drop trigger if exists set_clinics_updated_at on public.clinics;
create trigger set_clinics_updated_at
before update on public.clinics
for each row execute function public.set_updated_at();
