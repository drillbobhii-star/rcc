create table if not exists public.rcc_user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  preferred_language text not null default 'es'
    check (preferred_language in ('es', 'en')),
  appearance jsonb not null default '{}'::jsonb
    check (jsonb_typeof(appearance) = 'object'),
  updated_at timestamptz not null default now()
);

alter table public.rcc_user_preferences enable row level security;

revoke all on table public.rcc_user_preferences from anon, authenticated, public;
grant select, insert, update on table public.rcc_user_preferences to authenticated;

drop policy if exists "rcc_user_preferences_select_own" on public.rcc_user_preferences;
create policy "rcc_user_preferences_select_own"
  on public.rcc_user_preferences
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "rcc_user_preferences_insert_own" on public.rcc_user_preferences;
create policy "rcc_user_preferences_insert_own"
  on public.rcc_user_preferences
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "rcc_user_preferences_update_own" on public.rcc_user_preferences;
create policy "rcc_user_preferences_update_own"
  on public.rcc_user_preferences
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
