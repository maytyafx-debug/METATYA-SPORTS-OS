-- PROPOSAL ONLY — NOT A PRODUCTION MIGRATION.
-- Redacts legacy private keys from specialist audit JSON snapshots.
--
-- Mandatory preconditions before running this file in any environment:
-- 1. A fresh backup exists and a restore rehearsal has succeeded.
-- 2. The reviewed access-hardening migration has already revoked direct SELECT
--    from authenticated and service_role on this history table.
-- 3. The exact target database, tenant scope, retention decision, and operator
--    approval have been recorded.
-- 4. This proposal has passed PostgreSQL 17 replay on a restored isolated copy.
--
-- This script never selects, prints, exports, or logs private values.
-- It preserves all non-private JSON keys and records only a boolean marker.
-- It is idempotent: rerunning it does not change already-redacted rows.

\set ON_ERROR_STOP on

BEGIN;

DO $redact$
DECLARE
  v_before bigint;
  v_after bigint;
  v_updated integer;
  v_private_keys text[] := ARRAY['phone', 'birth_date', 'membership_number'];
BEGIN
  IF to_regclass('public.sports_specialist_profile_history') IS NULL THEN
    RAISE EXCEPTION 'Required specialist history relation is missing';
  END IF;

  -- Do not redact while direct API-role access is still enabled.
  IF has_table_privilege(
       'authenticated',
       'public.sports_specialist_profile_history',
       'SELECT'
     )
     OR has_table_privilege(
       'service_role',
       'public.sports_specialist_profile_history',
       'SELECT'
     ) THEN
    RAISE EXCEPTION
      'Containment precondition failed: authenticated/service_role still has direct history SELECT';
  END IF;

  LOCK TABLE public.sports_specialist_profile_history
    IN SHARE ROW EXCLUSIVE MODE;

  SELECT count(*)
    INTO v_before
  FROM public.sports_specialist_profile_history
  WHERE coalesce(old_data, '{}'::jsonb) ?| v_private_keys
     OR coalesce(new_data, '{}'::jsonb) ?| v_private_keys;

  UPDATE public.sports_specialist_profile_history
     SET old_data = CASE
           WHEN coalesce(old_data, '{}'::jsonb) ?| v_private_keys
             THEN (old_data - v_private_keys)
                  || jsonb_build_object('private_fields_redacted', true)
           ELSE old_data
         END,
         new_data = CASE
           WHEN coalesce(new_data, '{}'::jsonb) ?| v_private_keys
             THEN (new_data - v_private_keys)
                  || jsonb_build_object('private_fields_redacted', true)
           ELSE new_data
         END
   WHERE coalesce(old_data, '{}'::jsonb) ?| v_private_keys
      OR coalesce(new_data, '{}'::jsonb) ?| v_private_keys;

  GET DIAGNOSTICS v_updated = ROW_COUNT;

  SELECT count(*)
    INTO v_after
  FROM public.sports_specialist_profile_history
  WHERE coalesce(old_data, '{}'::jsonb) ?| v_private_keys
     OR coalesce(new_data, '{}'::jsonb) ?| v_private_keys;

  IF v_after <> 0 THEN
    RAISE EXCEPTION
      'Redaction postcondition failed: % rows still contain private keys',
      v_after;
  END IF;

  RAISE NOTICE
    'Specialist history redaction complete: matched_before=%, rows_updated=%, rows_remaining=%',
    v_before, v_updated, v_after;
END;
$redact$;

COMMIT;
