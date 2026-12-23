-- Public board members for the federation intro. Read-only, tenant-scoped, active terms only.
create or replace function public.get_public_sports_board(p_tenant_slug text)
returns table(position_title text, full_name text, position_rank integer)
language sql
stable
security definer
set search_path to 'pg_catalog', 'public'
as $function$
  select b.position_title_snapshot,
         m.full_name,
         case b.position_title_snapshot
           when 'رئیس هیئت' then 1
           when 'دبیر' then 2
           when 'خزانه دار' then 3
           else 4
         end
  from public.sports_board_membership_terms b
  join public.sports_tenants t on t.id = b.tenant_id
  join public.sports_members m on m.id = b.member_id
  where t.slug = trim(coalesce(p_tenant_slug, ''))
    and t.status = 'active'
    and m.status = 'active'
    and (b.end_date is null or b.end_date >= current_date)
  order by 3, 2;
$function$;

grant execute on function public.get_public_sports_board(text) to anon, authenticated;
