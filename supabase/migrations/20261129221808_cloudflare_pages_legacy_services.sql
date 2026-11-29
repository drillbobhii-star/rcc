-- RCC: replace Netlify Database-backed endpoints with Cloudflare Pages Functions.
-- These tables are server-only. No anon/authenticated policies or grants are created.
-- Do not cut over until the old Netlify Database contents have been exported and reconciled.

create table if not exists public.browser_journeys (
  id uuid primary key,
  completed boolean not null default false,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table if not exists public.workbench_preferences (
  id uuid primary key,
  settings jsonb not null default '{}'::jsonb,
  profiles text[] not null default '{}'::text[]
);

create table if not exists public.catalog_actions (
  visitor_id uuid not null,
  script_id text not null,
  action text not null check (action in ('copy', 'download')),
  day text not null check (day ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  constraint catalog_actions_pkey primary key (visitor_id, script_id, action, day)
);

create index if not exists catalog_actions_day_script_idx
  on public.catalog_actions (day, script_id);

create table if not exists public.visitors (
  id uuid primary key,
  first_seen_at timestamptz not null default now()
);

alter table public.browser_journeys enable row level security;
alter table public.workbench_preferences enable row level security;
alter table public.catalog_actions enable row level security;
alter table public.visitors enable row level security;

revoke all privileges on table
  public.browser_journeys,
  public.workbench_preferences,
  public.catalog_actions,
  public.visitors
from public, anon, authenticated;

grant select, insert, update, delete on table
  public.browser_journeys,
  public.workbench_preferences,
  public.catalog_actions,
  public.visitors
to service_role;

create or replace function public.rcc_save_browser_journey(
  p_id uuid,
  p_completed boolean,
  p_state jsonb
)
returns void
language sql
security invoker
set search_path = pg_catalog, public
as $function$
  insert into public.browser_journeys (id, completed, state)
  values (p_id, coalesce(p_completed, false), coalesce(p_state, '{}'::jsonb))
  on conflict (id) do update
    set completed = public.browser_journeys.completed or excluded.completed,
        state = excluded.state,
        updated_at = pg_catalog.now();
$function$;

create or replace function public.rcc_save_workbench_preferences(
  p_id uuid,
  p_settings jsonb,
  p_toggle_profile text
)
returns table(settings jsonb, profiles text[])
language plpgsql
security invoker
set search_path = pg_catalog, public
as $function$
begin
  insert into public.workbench_preferences (id)
  values (p_id)
  on conflict (id) do nothing;

  if p_settings is not null then
    update public.workbench_preferences as w
      set settings = p_settings
      where w.id = p_id;
  end if;

  if p_toggle_profile is not null then
    update public.workbench_preferences as w
      set profiles = case
        when p_toggle_profile = any(w.profiles) then array_remove(w.profiles, p_toggle_profile)
        when cardinality(w.profiles) < 200 then array_append(w.profiles, p_toggle_profile)
        else w.profiles
      end
      where w.id = p_id;
  end if;

  return query
    select w.settings, w.profiles
    from public.workbench_preferences as w
    where w.id = p_id;
end;
$function$;

create or replace function public.rcc_get_catalog_trends(
  p_since text,
  p_limit integer default 200
)
returns table(id text, total integer, copies integer, downloads integer)
language sql
security invoker
set search_path = pg_catalog, public
as $function$
  select
    ca.script_id as id,
    count(*)::integer as total,
    count(*) filter (where ca.action = 'copy')::integer as copies,
    count(*) filter (where ca.action = 'download')::integer as downloads
  from public.catalog_actions as ca
  where ca.day >= p_since
  group by ca.script_id
  order by count(*) desc, ca.script_id
  limit least(greatest(coalesce(p_limit, 200), 1), 200);
$function$;

create or replace function public.rcc_count_visitors()
returns bigint
language sql
security invoker
set search_path = pg_catalog, public
as $function$
  select count(*) from public.visitors;
$function$;

revoke all on function public.rcc_save_browser_journey(uuid, boolean, jsonb) from public, anon, authenticated;
revoke all on function public.rcc_save_workbench_preferences(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.rcc_get_catalog_trends(text, integer) from public, anon, authenticated;
revoke all on function public.rcc_count_visitors() from public, anon, authenticated;

grant execute on function public.rcc_save_browser_journey(uuid, boolean, jsonb) to service_role;
grant execute on function public.rcc_save_workbench_preferences(uuid, jsonb, text) to service_role;
grant execute on function public.rcc_get_catalog_trends(text, integer) to service_role;
grant execute on function public.rcc_count_visitors() to service_role;

notify pgrst, 'reload schema';
