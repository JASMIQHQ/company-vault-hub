-- Structural regression for the tender_lots tenant boundary.
-- This proves the deployed policy is authenticated-only and company-scoped.
-- A separate two-user/two-company runtime test is still required for full BOLA/IDOR assurance.
do $$
declare
  v_roles name[];
  v_cmd text;
  v_qual text;
begin
  select roles, cmd, qual
    into v_roles, v_cmd, v_qual
  from pg_policies
  where schemaname = 'public'
    and tablename = 'tender_lots'
    and policyname = 'tender_lots_company_select';

  if v_roles is null then
    raise exception 'tender_lots company-scoped SELECT policy is missing';
  end if;

  if not ('authenticated' = any(v_roles))
     or 'public' = any(v_roles)
     or 'anon' = any(v_roles) then
    raise exception 'tender_lots policy must target authenticated only';
  end if;

  if v_cmd <> 'SELECT' then
    raise exception 'tender_lots API policy must be SELECT-only';
  end if;

  if position('private.is_company_member' in coalesce(v_qual, '')) = 0
     or position('tender_lots.company_id' in coalesce(v_qual, '')) = 0
     or position('tender_lots.organization_id' in coalesce(v_qual, '')) = 0
     or position('tender_lots.tender_id' in coalesce(v_qual, '')) = 0
     or position('c.is_active' in coalesce(v_qual, '')) = 0 then
    raise exception 'tender_lots policy does not bind the row to an active company and its parent tender';
  end if;

  if has_table_privilege('anon', 'public.tender_lots', 'SELECT') then
    raise exception 'anon must not have SELECT privilege on tender_lots';
  end if;
end;
$$;
