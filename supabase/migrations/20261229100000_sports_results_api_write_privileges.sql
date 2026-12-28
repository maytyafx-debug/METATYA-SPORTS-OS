-- Restore the narrowly scoped write privileges required by the canonical
-- results API. RLS and API tenant/role checks remain the authorization boundary.
-- Void metadata stays trigger-owned and is intentionally not granted to clients.
BEGIN;

GRANT INSERT (
  category_label, is_public, published_at, published_by, change_reason
) ON TABLE public.sports_results TO authenticated;

GRANT UPDATE (
  category_label, published_at, published_by
) ON TABLE public.sports_results TO authenticated;

-- Keep tenant reassignment, client-authored status, and trigger-owned void
-- metadata unavailable to authenticated clients.
REVOKE INSERT (status) ON TABLE public.sports_results FROM PUBLIC, anon, authenticated;
REVOKE UPDATE (tenant_id, voided_at, voided_by, void_reason)
  ON TABLE public.sports_results FROM PUBLIC, anon, authenticated;

COMMIT;
