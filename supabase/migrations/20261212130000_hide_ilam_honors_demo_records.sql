-- Hide only the two explicitly identified Ilam shooting demo honor entries.
-- Preserve every record and its content; only revoke public visibility.
-- This migration is intentionally NOT applied to any live database by this change.
BEGIN;

UPDATE public.sports_honors AS h
SET is_public = false,
    updated_at = now()
FROM public.sports_tenants AS t
WHERE t.id = h.tenant_id
  AND t.slug = 'ilam-shooting'
  AND lower(btrim(coalesce(h.description, ''))) IN (
    'تست',
    'تست نرم افزار',
    'تست نرم‌افزار',
    'test',
    'test software'
  )
  AND h.is_public = true;

COMMIT;
