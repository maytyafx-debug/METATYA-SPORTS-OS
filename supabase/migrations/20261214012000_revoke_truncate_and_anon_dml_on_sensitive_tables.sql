-- Applied to live project megbqtoihsuouiaxpifl as revoke_truncate_and_anon_dml_on_sensitive_tables.
-- Privilege-only change: no data, policy, or schema is altered. TRUNCATE bypasses RLS, so it is removed from client roles.

revoke truncate on table public.sports_competition_registrations from anon, authenticated;
revoke insert, update, delete, references, trigger on table public.sports_competition_registrations from anon;
revoke truncate on table public.sports_honors from authenticated;
revoke truncate on table public.sports_specialist_profile_history from authenticated;
