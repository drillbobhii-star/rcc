-- RCC AI daily quota ledger. Only the server-side service role can use it.
CREATE TABLE IF NOT EXISTS public.rcc_ai_usage_daily (
  usage_date date NOT NULL,
  scope text NOT NULL CHECK (scope IN ('global', 'actor')),
  actor_key text NOT NULL,
  request_count integer NOT NULL DEFAULT 0 CHECK (request_count >= 0),
  PRIMARY KEY (usage_date, scope, actor_key)
);

CREATE TABLE IF NOT EXISTS public.rcc_ai_turns (
  actor_key text NOT NULL,
  turn_id uuid NOT NULL,
  usage_date date NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_key, turn_id)
);

ALTER TABLE public.rcc_ai_usage_daily ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rcc_ai_turns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rcc_ai_usage_daily FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.rcc_ai_turns FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rcc_ai_usage_daily TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rcc_ai_turns TO service_role;

CREATE OR REPLACE FUNCTION public.rcc_ai_consume_turn_quota(
  p_actor_key text,
  p_turn_id uuid,
  p_actor_limit integer DEFAULT 20,
  p_global_limit integer DEFAULT 500
)
RETURNS TABLE(allowed boolean, actor_requests integer, global_requests integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_date date := (now() AT TIME ZONE 'UTC')::date;
  v_global integer;
  v_actor integer;
  v_inserted integer;
BEGIN
  IF p_actor_key IS NULL OR length(p_actor_key) < 8 OR length(p_actor_key) > 160
     OR p_turn_id IS NULL OR p_actor_limit < 1 OR p_global_limit < 1 THEN
    RAISE EXCEPTION 'Invalid RCC AI quota arguments';
  END IF;

  -- The global row is locked first on every request, keeping concurrent
  -- quota updates serialized and avoiding overshooting the shared daily cap.
  INSERT INTO public.rcc_ai_usage_daily (usage_date, scope, actor_key, request_count)
  VALUES (v_date, 'global', 'all', 0)
  ON CONFLICT (usage_date, scope, actor_key) DO NOTHING;

  SELECT request_count INTO v_global
  FROM public.rcc_ai_usage_daily
  WHERE usage_date = v_date AND scope = 'global' AND actor_key = 'all'
  FOR UPDATE;

  IF v_global >= p_global_limit THEN
    RETURN QUERY SELECT false, 0, v_global;
    RETURN;
  END IF;

  INSERT INTO public.rcc_ai_usage_daily (usage_date, scope, actor_key, request_count)
  VALUES (v_date, 'actor', p_actor_key, 0)
  ON CONFLICT (usage_date, scope, actor_key) DO NOTHING;

  SELECT request_count INTO v_actor
  FROM public.rcc_ai_usage_daily
  WHERE usage_date = v_date AND scope = 'actor' AND actor_key = p_actor_key
  FOR UPDATE;

  -- Repeated model/tool rounds for the same user turn do not consume quota again.
  INSERT INTO public.rcc_ai_turns (actor_key, turn_id, usage_date)
  VALUES (p_actor_key, p_turn_id, v_date)
  ON CONFLICT (actor_key, turn_id) DO NOTHING;
  GET DIAGNOSTICS v_inserted = ROW_COUNT;

  IF v_inserted = 0 THEN
    RETURN QUERY SELECT true, v_actor, v_global;
    RETURN;
  END IF;

  IF v_actor >= p_actor_limit THEN
    DELETE FROM public.rcc_ai_turns
    WHERE actor_key = p_actor_key AND turn_id = p_turn_id;
    RETURN QUERY SELECT false, v_actor, v_global;
    RETURN;
  END IF;

  UPDATE public.rcc_ai_usage_daily
  SET request_count = request_count + 1
  WHERE usage_date = v_date AND scope = 'global' AND actor_key = 'all';

  UPDATE public.rcc_ai_usage_daily
  SET request_count = request_count + 1
  WHERE usage_date = v_date AND scope = 'actor' AND actor_key = p_actor_key;

  RETURN QUERY SELECT true, v_actor + 1, v_global + 1;
END;
$$;

REVOKE ALL ON FUNCTION public.rcc_ai_consume_turn_quota(text, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rcc_ai_consume_turn_quota(text, uuid, integer, integer) TO service_role;
