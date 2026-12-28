DO $$
BEGIN
  IF NOT has_column_privilege('authenticated', 'public.sports_results', 'category_label', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'is_public', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_at', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_by', 'INSERT')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'change_reason', 'INSERT') THEN
    RAISE EXCEPTION 'authenticated result creation is missing a required column privilege';
  END IF;

  IF NOT has_column_privilege('authenticated', 'public.sports_results', 'category_label', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_at', 'UPDATE')
     OR NOT has_column_privilege('authenticated', 'public.sports_results', 'published_by', 'UPDATE') THEN
    RAISE EXCEPTION 'authenticated result editing/publication is missing a required column privilege';
  END IF;

  IF has_column_privilege('authenticated', 'public.sports_results', 'tenant_id', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'voided_at', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'voided_by', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'void_reason', 'UPDATE')
     OR has_column_privilege('authenticated', 'public.sports_results', 'status', 'INSERT') THEN
    RAISE EXCEPTION 'result write privileges exceed the intended least-privilege boundary';
  END IF;
END;
$$;
