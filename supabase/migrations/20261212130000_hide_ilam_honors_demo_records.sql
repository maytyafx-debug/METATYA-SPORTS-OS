-- Hide only the two explicitly identified Ilam shooting demo honor entries.
-- Match the full identifying attributes; preserve every record and its content.
-- This migration is intentionally NOT applied to any live database by this change.
BEGIN;

UPDATE public.sports_honors AS h
SET is_public = false,
    updated_at = now()
FROM public.sports_tenants AS t
WHERE t.id = h.tenant_id
  AND t.slug = 'ilam-sports-board'
  AND h.achievement_year = 2026
  AND (
    (
      h.title = 'قهرمانی کشور'
      AND h.competition_name = 'ساری'
      AND h.sport_type = 'تفنگ'
      AND h.achievement_level = 'national'
      AND lower(btrim(coalesce(h.description, ''))) IN ('تست نرم افزار', 'تست نرم‌افزار')
    )
    OR
    (
      h.title = 'قهرمانی اسیا'
      AND h.competition_name = 'اسیا'
      AND h.sport_type = 'تیراندازی'
      AND h.achievement_level = 'international'
      AND lower(btrim(coalesce(h.description, ''))) = 'تست'
    )
  )
  AND h.is_public = true;

COMMIT;
