-- PROPOSAL ONLY — NOT A MIGRATION.
-- Talent Marketplace advanced capabilities: reputation, campaigns, matchmaking,
-- reverse bidding, brand placements, payment orchestration, subscriptions and badges.
-- Do not execute against production or any shared/live database.
-- Depends on the base sports_market_athletes/sponsors/contracts proposal.
begin;

create table if not exists public.sports_market_athlete_performance (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  sport_name varchar(100) not null,
  discipline varchar(120),
  performance_level varchar(40) not null,
  result_label varchar(140),
  result_value numeric(16,4),
  result_unit varchar(40),
  achieved_on date,
  source_label varchar(180),
  evidence_id uuid,
  verification_status varchar(20) not null default 'unverified'
    check (verification_status in ('unverified','pending','verified','rejected')),
  created_at timestamptz not null default now()
);
create index if not exists sports_market_performance_filter_idx
  on public.sports_market_athlete_performance(sport_name, performance_level, verification_status);
create index if not exists sports_market_performance_athlete_idx
  on public.sports_market_athlete_performance(athlete_id, achieved_on desc);

create table if not exists public.sports_market_athlete_evidence (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  evidence_type varchar(32) not null check (evidence_type in
    ('coach_endorsement','competition_result','federation_record','sponsor_feedback','identity_check')),
  source_label varchar(180) not null,
  source_reference text,
  status varchar(20) not null default 'submitted' check (status in ('submitted','verified','rejected','expired')),
  verified_by uuid references auth.users(id) on delete set null,
  verified_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.sports_market_athlete_performance
  add constraint sports_market_performance_evidence_fk
  foreign key (evidence_id) references public.sports_market_athlete_evidence(id) on delete set null;

create index if not exists sports_market_evidence_athlete_idx
  on public.sports_market_athlete_evidence(athlete_id, evidence_type, status);

create table if not exists public.sports_market_reputation_events (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  evidence_id uuid references public.sports_market_athlete_evidence(id) on delete set null,
  contract_id uuid references public.sports_market_contracts(id) on delete set null,
  event_type varchar(40) not null check (event_type in
    ('verified_history','coach_validation','sponsor_satisfaction','completed_contract','policy_violation','correction')),
  points_delta numeric(7,2) not null,
  rationale varchar(500) not null,
  source_key varchar(180) not null unique,
  created_at timestamptz not null default now()
);
create index if not exists sports_market_reputation_events_athlete_idx
  on public.sports_market_reputation_events(athlete_id, created_at desc);

create table if not exists public.sports_market_reputation_snapshots (
  athlete_id uuid primary key references public.sports_market_athletes(id) on delete cascade,
  score numeric(5,2) not null default 0 check (score between 0 and 100),
  score_version varchar(32) not null,
  confidence varchar(12) not null default 'low' check (confidence in ('low','medium','high')),
  verified_history_score numeric(5,2) not null default 0,
  coach_validation_score numeric(5,2) not null default 0,
  sponsor_feedback_score numeric(5,2) not null default 0,
  completed_partnership_score numeric(5,2) not null default 0,
  evidence_count integer not null default 0 check (evidence_count >= 0),
  calculated_at timestamptz not null default now()
);

create table if not exists public.sports_market_sponsor_campaigns (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sports_market_sponsors(id) on delete cascade,
  title varchar(180) not null,
  sport_names text[] not null default '{}',
  target_cities text[] not null default '{}',
  budget_min numeric(14,2) check (budget_min is null or budget_min >= 0),
  budget_max numeric(14,2) check (budget_max is null or budget_max >= 0),
  currency char(3) not null default 'IRR',
  athlete_level_min numeric(5,2) check (athlete_level_min is null or athlete_level_min between 0 and 100),
  athlete_level_max numeric(5,2) check (athlete_level_max is null or athlete_level_max between 0 and 100),
  status varchar(20) not null default 'draft' check (status in ('draft','active','paused','closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (budget_max is null or budget_min is null or budget_max >= budget_min),
  check (athlete_level_max is null or athlete_level_min is null or athlete_level_max >= athlete_level_min)
);

create table if not exists public.sports_market_match_recommendations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.sports_market_sponsor_campaigns(id) on delete cascade,
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  match_score numeric(5,2) not null check (match_score between 0 and 100),
  explanation jsonb not null default '{}'::jsonb check (jsonb_typeof(explanation) = 'object'),
  model_version varchar(80) not null,
  generated_at timestamptz not null default now(),
  unique(campaign_id, athlete_id, model_version)
);

create table if not exists public.sports_market_opportunities (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  title varchar(180) not null,
  description varchar(3000),
  requested_budget numeric(14,2) check (requested_budget is null or requested_budget >= 0),
  currency char(3) not null default 'IRR',
  deliverables jsonb not null default '[]'::jsonb check (jsonb_typeof(deliverables) = 'array'),
  status varchar(20) not null default 'open' check (status in ('draft','open','paused','awarded','closed')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.sports_market_bids (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references public.sports_market_opportunities(id) on delete cascade,
  sponsor_id uuid not null references public.sports_market_sponsors(id) on delete restrict,
  offer_amount numeric(14,2) not null check (offer_amount > 0),
  currency char(3) not null default 'IRR',
  proposal text,
  status varchar(20) not null default 'submitted' check (status in ('submitted','shortlisted','accepted','rejected','withdrawn')),
  created_at timestamptz not null default now(),
  unique(opportunity_id, sponsor_id)
);

create table if not exists public.sports_market_sponsor_brand_assets (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sports_market_sponsors(id) on delete cascade,
  asset_key text not null unique,
  original_filename varchar(255),
  mime_type varchar(100) not null,
  file_size_bytes bigint not null check (file_size_bytes between 1 and 5242880),
  scan_status varchar(20) not null default 'pending' check (scan_status in ('pending','clean','rejected')),
  approval_status varchar(20) not null default 'pending' check (approval_status in ('pending','approved','rejected')),
  created_at timestamptz not null default now()
);

create table if not exists public.sports_market_brand_placements (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.sports_market_contracts(id) on delete cascade,
  sponsor_id uuid not null references public.sports_market_sponsors(id) on delete restrict,
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  brand_name varchar(180) not null,
  brand_asset_id uuid not null references public.sports_market_sponsor_brand_assets(id) on delete restrict,
  placement_label varchar(80) not null default 'حامی رسمی',
  starts_at timestamptz,
  ends_at timestamptz,
  status varchar(20) not null default 'pending' check (status in ('pending','approved','active','ended','revoked')),
  approved_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);

-- This is an internal ledger/processor reference model, not a bank account or a
-- license to custody client funds. Actual funds must be handled by an approved,
-- regulated payment provider under applicable local law.
create table if not exists public.sports_market_payment_intents (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references public.sports_market_contracts(id) on delete restrict,
  payer_user_id uuid not null references auth.users(id) on delete restrict,
  payee_user_id uuid not null references auth.users(id) on delete restrict,
  provider varchar(80),
  provider_reference text unique,
  gross_amount numeric(14,2) not null check (gross_amount > 0),
  platform_fee numeric(14,2) not null default 0 check (platform_fee >= 0),
  net_amount numeric(14,2) not null check (net_amount >= 0),
  currency char(3) not null,
  status varchar(24) not null default 'created' check (status in
    ('created','authorized','held_by_provider','release_pending','released','refunded','disputed','failed','cancelled')),
  idempotency_key varchar(180) not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (gross_amount >= platform_fee and gross_amount - platform_fee = net_amount)
);

create table if not exists public.sports_market_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id uuid not null references public.sports_market_payment_intents(id) on delete restrict,
  entry_type varchar(24) not null check (entry_type in ('authorization','provider_hold','release','platform_fee','refund','chargeback','adjustment')),
  amount numeric(14,2) not null check (amount >= 0),
  currency char(3) not null,
  provider_reference text,
  idempotency_key varchar(180) not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.sports_market_sponsor_subscriptions (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sports_market_sponsors(id) on delete cascade,
  plan_code varchar(40) not null,
  status varchar(20) not null default 'pending' check (status in ('pending','active','past_due','cancelled','expired')),
  starts_at timestamptz,
  ends_at timestamptz,
  provider_subscription_ref text unique,
  created_at timestamptz not null default now()
);

create table if not exists public.sports_market_badges (
  id uuid primary key default gen_random_uuid(),
  code varchar(60) not null unique,
  title varchar(120) not null,
  description varchar(500),
  badge_type varchar(24) not null check (badge_type in ('earned','verified','purchased','sponsor')),
  criteria jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.sports_market_athlete_badges (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.sports_market_athletes(id) on delete cascade,
  badge_id uuid not null references public.sports_market_badges(id) on delete restrict,
  awarded_by uuid references auth.users(id) on delete set null,
  purchase_reference text,
  status varchar(20) not null default 'active' check (status in ('pending','active','revoked','expired')),
  awarded_at timestamptz not null default now(),
  unique(athlete_id, badge_id)
);

-- All advanced tables default to deny. Production policies must be reviewed and
-- added after tenant/RLS integration tests; do not expose these via anon grants.
do $$
declare t text;
begin
  foreach t in array array[
    'sports_market_athlete_performance','sports_market_athlete_evidence','sports_market_reputation_events',
    'sports_market_reputation_snapshots','sports_market_sponsor_campaigns',
    'sports_market_match_recommendations','sports_market_opportunities',
    'sports_market_bids','sports_market_sponsor_brand_assets','sports_market_brand_placements',
    'sports_market_payment_intents','sports_market_ledger_entries',
    'sports_market_sponsor_subscriptions','sports_market_badges',
    'sports_market_athlete_badges'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('alter table public.%I force row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

comment on table public.sports_market_athlete_performance is
  'Structured sport-specific performance and level data; only verified rows should be used for sponsor filtering.';
comment on table public.sports_market_sponsor_brand_assets is
  'Sponsor-owned logo assets; activation requires malware scan and operator approval.';
comment on table public.sports_market_reputation_snapshots is
  'Explainable reputation score snapshot; purchased badges and paid placement must never affect score.';
comment on table public.sports_market_match_recommendations is
  'Explainable sponsor-to-athlete candidate ranking; exclude minors and disallowed sensitive attributes.';
comment on table public.sports_market_payment_intents is
  'Payment-provider orchestration metadata only; platform does not custody funds through this table.';
comment on table public.sports_market_ledger_entries is
  'Append-only reconciliation evidence; no client insert/update/delete privileges.';

commit;
