\\set ON_ERROR_STOP on
-- Local Supabase only: preserve the real Auth and Storage schemas/services.
-- The historical migration replay needs this harmless event-trigger helper.
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
RETURNS event_trigger
LANGUAGE plpgsql
AS $$ BEGIN NULL; END $$;
