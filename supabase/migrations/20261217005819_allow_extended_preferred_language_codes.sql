ALTER TABLE public.rcc_user_preferences
  DROP CONSTRAINT IF EXISTS rcc_user_preferences_preferred_language_check;

ALTER TABLE public.rcc_user_preferences
  ADD CONSTRAINT rcc_user_preferences_preferred_language_check
  CHECK (preferred_language ~ '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$');
