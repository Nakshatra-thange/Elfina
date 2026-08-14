-- ============================================================
-- Elfina match engine — core schema
-- Postgres 14+
-- ============================================================

create extension if not exists "uuid-ossp";
create extension if not exists pgcrypto;

-- ---------- Core identity tables ----------

create table clients (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  whatsapp_number text not null unique,
  email text,
  created_at timestamptz not null default now()
);

create table therapists (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  screening_status text not null default 'pending'
    check (screening_status in ('pending', 'in_review', 'approved', 'rejected')),
  years_experience integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Feature vectors (the "40+ variables") ----------
-- High-cardinality fields we filter/index on are real columns.
-- Everything else lives in jsonb so new questionnaire fields don't
-- require a migration on every release — see scoring.ts for how
-- the variable set is meant to grow.

create table client_preferences (
  client_id uuid primary key references clients(id) on delete cascade,
  concerns text[] not null default '{}',
  preferred_gender text,
  preferred_languages text[] not null default '{}',
  budget_min_inr integer,
  budget_max_inr integer,
  availability jsonb not null default '[]',
  values_and_style jsonb not null default '{}',
  deal_breakers text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table therapist_profiles (
  therapist_id uuid primary key references therapists(id) on delete cascade,
  specialties text[] not null default '{}',
  modalities text[] not null default '{}',
  gender text,
  languages text[] not null default '{}',
  session_rate_inr integer,
  availability jsonb not null default '[]',
  values_and_style jsonb not null default '{}',
  updated_at timestamptz not null default now()
);

-- GIN indexes so a Postgres-side prefilter (used for cache warm-up
-- and as a fallback path if the in-memory scorer is unavailable)
-- stays fast as the therapist pool grows.
create index idx_therapist_specialties on therapist_profiles using gin (specialties);
create index idx_therapist_languages on therapist_profiles using gin (languages);
create index idx_client_concerns on client_preferences using gin (concerns);

-- ---------- Async matching pipeline (outbox pattern) ----------
-- A request is written here durably BEFORE being published to the
-- Redis stream. Workers update status against this table, so a
-- crashed worker or a dropped stream message never silently loses
-- a client's request — it just stays 'pending' and gets retried.

create table match_requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references clients(id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index idx_match_requests_status on match_requests (status, created_at);

-- ---------- Match results ----------

create table matches (
  id uuid primary key default gen_random_uuid(),
  match_request_id uuid not null references match_requests(id) on delete cascade,
  client_id uuid not null references clients(id) on delete cascade,
  therapist_id uuid not null references therapists(id) on delete cascade,
  score numeric(5,4) not null check (score >= 0 and score <= 1),
  explanation jsonb not null,
  rank integer not null,
  created_at timestamptz not null default now()
);

create index idx_matches_client on matches (client_id, rank);