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
  request_count integer NOT NULL DEFAULT 1 CHECK (request_count >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor_key, turn_id, usage_date)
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
RETURNS TABLE(allowed boolean, actor_requests integer, global_requests integer, turn_requests integer)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_date date := (now() AT TIME ZONE 'UTC')::date;
  v_global integer;
  v_actor integer;
  v_turn_requests integer;
BEGIN
  IF p_actor_key IS NULL OR length(p_actor_key) < 8 OR length(p_actor_key) > 160
     OR p_turn_id IS NULL OR p_actor_limit < 1 OR p_global_limit < 1 THEN
    RAISE EXCEPTION 'Invalid RCC AI quota arguments';
  END IF;

  -- Lock in a consistent order, then count every model round for this turn.
  INSERT INTO public.rcc_ai_usage_daily (usage_date, scope, actor_key, request_count)
  VALUES (v_date, 'global', 'all', 0)
  ON CONFLICT (usage_date, scope, actor_key) DO NOTHING;
  SELECT request_count INTO v_global
  FROM public.rcc_ai_usage_daily
  WHERE usage_date = v_date AND scope = 'global' AND actor_key = 'all'
  FOR UPDATE;

  INSERT INTO public.rcc_ai_usage_daily (usage_date, scope, actor_key, request_count)
  VALUES (v_date, 'actor', p_actor_key, 0)
  ON CONFLICT (usage_date, scope, actor_key) DO NOTHING;
  SELECT request_count INTO v_actor
  FROM public.rcc_ai_usage_daily
  WHERE usage_date = v_date AND scope = 'actor' AND actor_key = p_actor_key
  FOR UPDATE;

  INSERT INTO public.rcc_ai_turns (actor_key, turn_id, usage_date, request_count)
  VALUES (p_actor_key, p_turn_id, v_date, 1)
  ON CONFLICT (actor_key, turn_id, usage_date)
  DO UPDATE SET request_count = public.rcc_ai_turns.request_count + 1
  RETURNING request_count INTO v_turn_requests;

  IF v_turn_requests > 5 THEN
    UPDATE public.rcc_ai_turns
    SET request_count = request_count - 1
    WHERE actor_key = p_actor_key AND turn_id = p_turn_id AND usage_date = v_date;
    RETURN QUERY SELECT false, v_actor, v_global, 5;
    RETURN;
  END IF;

  -- Repeated model/tool rounds for the same turn do not consume a new daily turn.
  IF v_turn_requests > 1 THEN
    RETURN QUERY SELECT true, v_actor, v_global, v_turn_requests;
    RETURN;
  END IF;

  IF v_global >= p_global_limit THEN
    DELETE FROM public.rcc_ai_turns
    WHERE actor_key = p_actor_key AND turn_id = p_turn_id AND usage_date = v_date;
    RETURN QUERY SELECT false, v_actor, v_global, v_turn_requests;
    RETURN;
  END IF;

  IF v_actor >= p_actor_limit THEN
    DELETE FROM public.rcc_ai_turns
    WHERE actor_key = p_actor_key AND turn_id = p_turn_id AND usage_date = v_date;
    RETURN QUERY SELECT false, v_actor, v_global, v_turn_requests;
    RETURN;
  END IF;

  UPDATE public.rcc_ai_usage_daily
  SET request_count = request_count + 1
  WHERE usage_date = v_date AND scope = 'global' AND actor_key = 'all';
  UPDATE public.rcc_ai_usage_daily
  SET request_count = request_count + 1
  WHERE usage_date = v_date AND scope = 'actor' AND actor_key = p_actor_key;

  RETURN QUERY SELECT true, v_actor + 1, v_global + 1, v_turn_requests;
END;
$$;

REVOKE ALL ON FUNCTION public.rcc_ai_consume_turn_quota(text, uuid, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rcc_ai_consume_turn_quota(text, uuid, integer, integer) TO service_role;
