-- Refund exactly one RCC AI daily request when the model cannot produce a response.
-- The same lock order as rcc_consume_ai_quota_once prevents deadlocks.
-- The request row is deleted atomically, making repeated refunds idempotent.
create or replace function public.rcc_refund_ai_quota_once(
  p_user_id uuid,
  p_request_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_today date := (timezone('utc', now()))::date;
  v_user_used integer;
  v_global_used integer;
  v_calls integer;
  v_reset timestamptz := ((timezone('utc', now()))::date + 1)::timestamp at time zone 'UTC';
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'service role required';
  end if;
  if p_user_id is null or p_request_id is null then
    raise exception 'user id and request id required';
  end if;

  -- Match the consume function's fixed lock order: user, global, request.
  select requests_used into v_user_used
    from public.rcc_ai_daily_usage
   where user_id = p_user_id and usage_date = v_today
   for update;

  select requests_used into v_global_used
    from public.rcc_ai_global_daily_usage
   where usage_date = v_today
   for update;

  select calls_used into v_calls
    from public.rcc_ai_request_usage
   where user_id = p_user_id and usage_date = v_today and request_id = p_request_id
   for update;

  if v_calls is null then
    return jsonb_build_object(
      'refunded', false,
      'reason', 'already_refunded_or_not_found',
      'windowEndsAt', v_reset
    );
  end if;

  if v_user_used is null or v_global_used is null then
    raise exception 'quota accounting rows missing';
  end if;

  delete from public.rcc_ai_request_usage
   where user_id = p_user_id and usage_date = v_today and request_id = p_request_id;

  update public.rcc_ai_daily_usage
     set requests_used = greatest(requests_used - 1, 0),
         updated_at = now()
   where user_id = p_user_id and usage_date = v_today
   returning requests_used into v_user_used;

  update public.rcc_ai_global_daily_usage
     set requests_used = greatest(requests_used - 1, 0),
         updated_at = now()
   where usage_date = v_today
   returning requests_used into v_global_used;

  return jsonb_build_object(
    'refunded', true,
    'used', v_user_used,
    'globalUsed', v_global_used,
    'windowEndsAt', v_reset
  );
end;
$$;

revoke all on function public.rcc_refund_ai_quota_once(uuid, uuid) from public, anon, authenticated;
grant execute on function public.rcc_refund_ai_quota_once(uuid, uuid) to service_role;
