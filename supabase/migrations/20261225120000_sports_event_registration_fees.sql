-- Additive compatibility migration for competition registration fees.
-- Existing events remain unchanged; fee fields are optional.
ALTER TABLE public.sports_events
  ADD COLUMN IF NOT EXISTS registration_fee_amount bigint,
  ADD COLUMN IF NOT EXISTS registration_fee_currency text;

COMMENT ON COLUMN public.sports_events.registration_fee_amount IS
  'Optional registration fee amount in the event currency smallest displayed unit (e.g. toman).';
COMMENT ON COLUMN public.sports_events.registration_fee_currency IS
  'Optional ISO-like currency label for the registration fee (e.g. IRR or toman).';
