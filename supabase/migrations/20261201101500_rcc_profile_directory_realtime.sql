-- Keep the profile directory view private to signed-in members; other profile surfaces are unchanged.
revoke all on table public.rcc_public_profiles from public, anon;
grant select on table public.rcc_public_profiles to authenticated;

-- Publish a minimal, authenticated-only revision event for the profile directory.
-- Do not subscribe browser clients to public.profiles: that table contains private columns.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.rcc_profile_directory_revision (
  singleton boolean primary key default true check (singleton is true),
  revision bigint not null default 0,
  updated_at timestamptz not null default now()
);

insert into public.rcc_profile_directory_revision (singleton, revision)
values (true, 0)
on conflict (singleton) do nothing;

alter table public.rcc_profile_directory_revision enable row level security;
revoke all on table public.rcc_profile_directory_revision from public, anon, authenticated;
grant select on table public.rcc_profile_directory_revision to authenticated;

drop policy if exists "Authenticated users can listen for profile directory updates"
  on public.rcc_profile_directory_revision;

create policy "Authenticated users can listen for profile directory updates"
  on public.rcc_profile_directory_revision
  for select
  to authenticated
  using (true);

create or replace function private.bump_rcc_profile_directory_revision()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.rcc_profile_directory_revision
  set revision = revision + 1,
      updated_at = clock_timestamp()
  where singleton is true;

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.bump_rcc_profile_directory_revision()
  from public, anon, authenticated;

drop trigger if exists profiles_directory_revision
  on public.profiles;

create trigger profiles_directory_revision
after insert or update or delete
on public.profiles
for each row
execute function private.bump_rcc_profile_directory_revision();

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'rcc_profile_directory_revision'
  ) then
    execute 'alter publication supabase_realtime add table public.rcc_profile_directory_revision';
  end if;
end $$;
