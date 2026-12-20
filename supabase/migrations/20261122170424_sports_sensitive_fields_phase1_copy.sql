ALTER TABLE public.sports_athlete_profiles
  ADD COLUMN IF NOT EXISTS birth_date date,
  ADD COLUMN IF NOT EXISTS membership_number varchar(40),
  ADD COLUMN IF NOT EXISTS phone text;

INSERT INTO public.sports_athlete_profiles (tenant_id, member_id, birth_date, membership_number, phone)
SELECT m.tenant_id, m.id, m.birth_date, m.membership_number, m.phone
FROM public.sports_members m
WHERE m.birth_date IS NOT NULL OR m.membership_number IS NOT NULL OR m.phone IS NOT NULL
ON CONFLICT (member_id, tenant_id) DO UPDATE SET
  birth_date        = COALESCE(public.sports_athlete_profiles.birth_date, EXCLUDED.birth_date),
  membership_number = COALESCE(public.sports_athlete_profiles.membership_number, EXCLUDED.membership_number),
  phone             = COALESCE(public.sports_athlete_profiles.phone, EXCLUDED.phone);