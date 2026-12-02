-- The legacy finance_ledger is not yet a dues/payment module. These additive,
-- NOT VALID checks leave old rows untouched while rejecting incomplete new entries.
BEGIN;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.finance_ledger'::regclass
      AND conname = 'finance_ledger_type_nonblank_check'
  ) THEN
    ALTER TABLE public.finance_ledger
      ADD CONSTRAINT finance_ledger_type_nonblank_check
      CHECK (type IS NOT NULL AND length(btrim(type)) > 0) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.finance_ledger'::regclass
      AND conname = 'finance_ledger_amount_present_check'
  ) THEN
    ALTER TABLE public.finance_ledger
      ADD CONSTRAINT finance_ledger_amount_present_check
      CHECK (amount IS NOT NULL) NOT VALID;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conrelid = 'public.finance_ledger'::regclass
      AND conname = 'finance_ledger_currency_nonblank_check'
  ) THEN
    ALTER TABLE public.finance_ledger
      ADD CONSTRAINT finance_ledger_currency_nonblank_check
      CHECK (currency IS NOT NULL AND length(btrim(currency)) > 0) NOT VALID;
  END IF;
END;
$$;

COMMENT ON CONSTRAINT finance_ledger_type_nonblank_check ON public.finance_ledger IS
  'Baseline required-field guard; validate legacy rows only after an approved cleanup.';
COMMENT ON CONSTRAINT finance_ledger_amount_present_check ON public.finance_ledger IS
  'Baseline required-field guard; does not impose debit/credit sign semantics.';
COMMENT ON CONSTRAINT finance_ledger_currency_nonblank_check ON public.finance_ledger IS
  'Baseline required-field guard; intentionally does not guess supported currency codes.';

COMMIT;
