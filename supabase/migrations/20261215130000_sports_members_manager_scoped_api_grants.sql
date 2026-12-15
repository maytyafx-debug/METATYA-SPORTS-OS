-- Grant only the member fields required by the manager-facing specialist registry.
-- Row access remains restricted by the existing sports_members RLS policies.
-- Private contact/identity fields are intentionally not exposed to authenticated clients.

REVOKE SELECT, INSERT ON TABLE public.sports_members FROM authenticated;

GRANT SELECT (id, tenant_id, full_name, sport_type, status)
  ON TABLE public.sports_members TO authenticated;

GRANT INSERT (tenant_id, full_name, sport_type, status, membership_number, category)
  ON TABLE public.sports_members TO authenticated;

GRANT UPDATE (full_name, sport_type, change_reason)
  ON TABLE public.sports_members TO authenticated;
