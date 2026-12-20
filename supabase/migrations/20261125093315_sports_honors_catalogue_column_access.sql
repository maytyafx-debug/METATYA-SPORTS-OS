-- Allow tenant managers to read the canonical sport reference on honor records.
GRANT SELECT (sport_catalogue_id) ON public.sports_honors TO authenticated;
