-- Applied to live project megbqtoihsuouiaxpifl as revoke_anon_select_competition_registrations.
-- Privilege-only change. anon had no RLS policy on this table, so this does not change observable behavior.

revoke select on table public.sports_competition_registrations from anon;
