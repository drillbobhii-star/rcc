-- RCC AI Script Vault Phase A: metadata only. No code or provider secrets.
create table if not exists public.rcc_vault_jobs (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references auth.users(id) on delete set null,
  query text not null check (char_length(query) between 3 and 500),
  providers text[] not null check (cardinality(providers) between 1 and 2),
  status text not null default 'queued' check (status in ('queued','processing','completed','partial','failed')),
  result_count integer not null default 0 check (result_count >= 0),
  candidate_count integer not null default 0 check (candidate_count >= 0),
  error_summary text,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  completed_at timestamptz
);
create table if not exists public.rcc_vault_candidates (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.rcc_vault_jobs(id) on delete cascade,
  last_job_id uuid references public.rcc_vault_jobs(id) on delete set null,
  provider text not null check (provider in ('tavily','serper')),
  providers text[] not null default '{}',
  title text not null check (char_length(title) between 1 and 300),
  snippet text not null default '' check (char_length(snippet) <= 3000),
  source_url text not null check (source_url ~ '^https://'),
  canonical_url text not null unique check (canonical_url ~ '^https://'),
  source_domain text not null,
  published_at timestamptz,
  source_repository text,
  original_path text,
  source_commit text,
  ai_summary text,
  language text,
  category text not null default 'others',
  what_it_does text,
  compatibility_notes text,
  risk_flags jsonb not null default '[]'::jsonb,
  confidence numeric check (confidence is null or (confidence >= 0 and confidence <= 1)),
  license_spdx text,
  license_url text,
  license_status text not null default 'unknown',
  content_sha256 text,
  vault_path text,
  duplicate_of uuid references public.rcc_vault_candidates(id) on delete set null,
  status text not null default 'needs_review' check (status in ('discovered','needs_review','pending_license','approved','stored','rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists rcc_vault_jobs_created_at_idx on public.rcc_vault_jobs(created_at desc);
create index if not exists rcc_vault_jobs_status_idx on public.rcc_vault_jobs(status,created_at desc);
create index if not exists rcc_vault_candidates_status_idx on public.rcc_vault_candidates(status,created_at desc);
create index if not exists rcc_vault_candidates_job_idx on public.rcc_vault_candidates(job_id);
create index if not exists rcc_vault_candidates_domain_idx on public.rcc_vault_candidates(source_domain);
create table if not exists public.rcc_vault_events (
  id uuid primary key default gen_random_uuid(),
  job_id uuid references public.rcc_vault_jobs(id) on delete set null,
  candidate_id uuid references public.rcc_vault_candidates(id) on delete set null,
  event_type text not null check (char_length(event_type) between 1 and 80),
  actor_id uuid references auth.users(id) on delete set null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists rcc_vault_events_job_idx on public.rcc_vault_events(job_id,created_at desc);
alter table public.rcc_vault_jobs enable row level security;
alter table public.rcc_vault_candidates enable row level security;
alter table public.rcc_vault_events enable row level security;
revoke all on public.rcc_vault_jobs from anon,authenticated;
revoke all on public.rcc_vault_candidates from anon,authenticated;
revoke all on public.rcc_vault_events from anon,authenticated;
grant select,insert,update on public.rcc_vault_jobs to service_role;
grant select,insert,update on public.rcc_vault_candidates to service_role;
grant select,insert on public.rcc_vault_events to service_role;
revoke update,delete on public.rcc_vault_events from service_role;
