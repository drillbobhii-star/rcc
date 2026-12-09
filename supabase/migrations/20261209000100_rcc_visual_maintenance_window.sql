-- RCC visual-only maintenance window.
-- The first production request creates the singleton row. ON CONFLICT DO NOTHING
-- ensures refreshes, restarts, and later deploys never reset the 15-hour deadline.
CREATE TABLE IF NOT EXISTS public.rcc_maintenance_window (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton = true),
  activated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 hours')
);

ALTER TABLE public.rcc_maintenance_window ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.rcc_maintenance_window FROM anon, authenticated;
GRANT ALL ON public.rcc_maintenance_window TO service_role;
