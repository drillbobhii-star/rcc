-- Idempotent daily quota accounting for one logical RCC AI user message.
-- Tool rounds share one request ID and do not consume additional daily requests.
create table if not exists public.rcc_ai_request_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null,
  request_id uuid not null,
  calls_used integer not null default 1 check (calls_used >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, usage_date, request_id)
);
alter table public.rcc_ai_request_usage enable row level security;
revoke all on public.rcc_ai_request_usage from public, anon, authenticated;
grant all on public.rcc_ai_request_usage to service_role;

create or replace function public.rcc_consume_ai_quota_once(
  p_user_id uuid, p_request_id uuid,
  p_user_daily_limit integer default 20,
  p_global_daily_limit integer default 500,
  p_max_request_calls integer default 4
)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (timezone('utc', now()))::date;
  v_user_used integer;
  v_global_used integer;
  v_calls integer;
  v_user_limit integer := least(greatest(coalesce(p_user_daily_limit, 20), 1), 1000);
  v_global_limit integer := least(greatest(coalesce(p_global_daily_limit, 500), 1), 100000);
  v_max_calls integer := least(greatest(coalesce(p_max_request_calls, 4), 1), 4);
  v_reset timestamptz := ((timezone('utc', now()))::date + 1)::timestamp at time zone 'UTC';
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'service role required'; end if;
  if p_user_id is null or p_request_id is null then raise exception 'user id and request id required'; end if;

  insert into public.rcc_ai_daily_usage (user_id, usage_date, requests_used)
  values (p_user_id, v_today, 0) on conflict (user_id, usage_date) do nothing;
  insert into public.rcc_ai_global_daily_usage (usage_date, requests_used)
  values (v_today, 0) on conflict (usage_date) do nothing;

  -- Fixed lock order; the user row serializes concurrent continuations for this request.
  select requests_used into v_user_used from public.rcc_ai_daily_usage
   where user_id = p_user_id and usage_date = v_today for update;
  select requests_used into v_global_used from public.rcc_ai_global_daily_usage
   where usage_date = v_today for update;
  select calls_used into v_calls from public.rcc_ai_request_usage
   where user_id = p_user_id and usage_date = v_today and request_id = p_request_id for update;

  if v_calls is not null then
    if v_calls >= v_max_calls then
      return jsonb_build_object('allowed', false, 'scope', 'request', 'used', v_calls, 'limit', v_max_calls, 'windowEndsAt', v_reset);
    end if;
    update public.rcc_ai_request_usage set calls_used = v_calls + 1, updated_at = now()
     where user_id = p_user_id and usage_date = v_today and request_id = p_request_id;
    return jsonb_build_object('allowed', true, 'scope', 'continuation', 'duplicate', true,
      'requestCallsUsed', v_calls + 1, 'requestCallsLimit', v_max_calls,
      'used', v_user_used, 'limit', v_user_limit, 'globalUsed', v_global_used,
      'globalLimit', v_global_limit, 'windowEndsAt', v_reset);
  end if;

  if v_user_used >= v_user_limit then
    return jsonb_build_object('allowed', false, 'scope', 'user', 'used', v_user_used, 'limit', v_user_limit,
      'globalUsed', v_global_used, 'globalLimit', v_global_limit, 'windowEndsAt', v_reset);
  end if;
  if v_global_used >= v_global_limit then
    return jsonb_build_object('allowed', false, 'scope', 'global', 'used', v_global_used, 'limit', v_global_limit,
      'userUsed', v_user_used, 'userLimit', v_user_limit, 'windowEndsAt', v_reset);
  end if;

  insert into public.rcc_ai_request_usage (user_id, usage_date, request_id, calls_used)
  values (p_user_id, v_today, p_request_id, 1);
  update public.rcc_ai_daily_usage set requests_used = v_user_used + 1, updated_at = now()
   where user_id = p_user_id and usage_date = v_today;
  update public.rcc_ai_global_daily_usage set requests_used = v_global_used + 1, updated_at = now()
   where usage_date = v_today;

  return jsonb_build_object('allowed', true, 'scope', 'ok', 'duplicate', false,
    'requestCallsUsed', 1, 'requestCallsLimit', v_max_calls,
    'used', v_user_used + 1, 'limit', v_user_limit,
    'globalUsed', v_global_used + 1, 'globalLimit', v_global_limit, 'windowEndsAt', v_reset);
end;
$$;
revoke all on function public.rcc_consume_ai_quota_once(uuid, uuid, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.rcc_consume_ai_quota_once(uuid, uuid, integer, integer, integer) to service_role;
