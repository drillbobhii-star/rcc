-- Shared daily request budget for RCC AI.
-- Access is exclusively through the service-role RPC; browsers cannot read or write usage.
create table if not exists public.rcc_ai_daily_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  requests_used integer not null default 0 check (requests_used >= 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date)
);

alter table public.rcc_ai_daily_usage enable row level security;
revoke all on public.rcc_ai_daily_usage from public, anon, authenticated;
grant all on public.rcc_ai_daily_usage to service_role;

create or replace function public.rcc_consume_ai_quota(
  p_user_id uuid,
  p_daily_limit integer default 20
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (timezone('utc', now()))::date;
  v_used integer;
  v_limit integer := least(greatest(coalesce(p_daily_limit, 20), 1), 1000);
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if p_user_id is null then
    raise exception 'user id required';
  end if;

  insert into public.rcc_ai_daily_usage (user_id, usage_date, requests_used)
  values (p_user_id, v_today, 0)
  on conflict (user_id, usage_date) do nothing;

  select requests_used
    into v_used
    from public.rcc_ai_daily_usage
   where user_id = p_user_id and usage_date = v_today
   for update;

  if v_used >= v_limit then
    return jsonb_build_object(
      'allowed', false,
      'used', v_used,
      'limit', v_limit,
      'windowEndsAt', ((v_today + 1)::timestamp at time zone 'UTC')
    );
  end if;

  update public.rcc_ai_daily_usage
     set requests_used = v_used + 1,
         updated_at = now()
   where user_id = p_user_id and usage_date = v_today;

  return jsonb_build_object(
    'allowed', true,
    'used', v_used + 1,
    'limit', v_limit,
    'windowEndsAt', ((v_today + 1)::timestamp at time zone 'UTC')
  );
end;
$$;

revoke all on function public.rcc_consume_ai_quota(uuid, integer) from public, anon, authenticated;
grant execute on function public.rcc_consume_ai_quota(uuid, integer) to service_role;
