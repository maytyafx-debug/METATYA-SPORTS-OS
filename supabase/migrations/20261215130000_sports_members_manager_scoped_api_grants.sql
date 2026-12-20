-- Grant only the non-sensitive member fields required by manager workflows.
-- Phone and birth date remain in sports_member_private behind its own RLS policies.
-- Row access remains restricted by the existing sports_members tenant RLS policies.

REVOKE ALL PRIVILEGES ON TABLE public.sports_members FROM authenticated;

GRANT SELECT (id, tenant_id, full_name, sport_type, status, membership_number, category)
  ON TABLE public.sports_members TO authenticated;

GRANT INSERT (tenant_id, full_name, sport_type, status, membership_number, category)
  ON TABLE public.sports_members TO authenticated;

GRANT UPDATE (full_name, sport_type, status, membership_number, category)
  ON TABLE public.sports_members TO authenticated;
