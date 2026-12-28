BEGIN;

-- Publication state is changed only through the guarded publication RPC.
REVOKE UPDATE (is_public, published_at, published_by)
  ON public.sports_public_announcements FROM authenticated;

COMMIT;
