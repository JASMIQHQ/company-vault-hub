-- Tender outcome integrity, tenant scope and immutable attribution regression.
do $$
declare
  v_function oid := 'private.enforce_tender_outcome_integrity()'::regprocedure;
  v_definition text;
  v_owner name;
  v_config text[];
  v_definer boolean;
begin
  select pg_get_userbyid(proowner), proconfig, prosecdef,
         lower(regexp_replace(pg_get_functiondef(oid), E'\\s+', ' ', 'g'))
    into v_owner, v_config, v_definer, v_definition
    from pg_proc where oid = v_function;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config, array[]::text[]))) then
    raise exception 'Outcome trigger must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if position('private.is_company_member' in v_definition) = 0
     or position('public.is_org_member' in v_definition) = 0
     or position('new.entered_by := auth.uid()' in v_definition) = 0
     or position('new.entered_by := old.entered_by' in v_definition) = 0
     or position('new.tender_id is distinct from old.tender_id' in v_definition) = 0
     or position('public.activity_log' in v_definition) = 0 then
    raise exception 'Outcome trigger is missing membership, attribution immutability or audit checks';
  end if;

  if has_function_privilege('authenticated',v_function,'EXECUTE')
     or has_function_privilege('anon',v_function,'EXECUTE')
     or has_function_privilege('service_role',v_function,'EXECUTE') then
    raise exception 'Outcome trigger function must not be directly executable by API roles';
  end if;

  if not exists (select 1 from pg_indexes where schemaname='public'
    and tablename='tender_outcomes' and indexname='tender_outcomes_one_per_tender_uidx') then
    raise exception 'One-outcome-per-tender unique index is missing';
  end if;

  if not exists (select 1 from pg_policies where schemaname='public'
    and tablename='tender_outcomes' and policyname='tender_outcomes_company_select' and cmd='SELECT')
     or not exists (select 1 from pg_policies where schemaname='public'
    and tablename='tender_outcomes' and policyname='tender_outcomes_company_insert' and cmd='INSERT')
     or not exists (select 1 from pg_policies where schemaname='public'
    and tablename='tender_outcomes' and policyname='tender_outcomes_company_update' and cmd='UPDATE') then
    raise exception 'Company-scoped outcome policies are incomplete';
  end if;

  if not has_table_privilege('authenticated','public.tender_outcomes','SELECT')
     or not has_table_privilege('authenticated','public.tender_outcomes','INSERT')
     or not has_table_privilege('authenticated','public.tender_outcomes','UPDATE')
     or has_table_privilege('authenticated','public.tender_outcomes','DELETE') then
    raise exception 'Outcome table grants must be SELECT/INSERT/UPDATE only';
  end if;
end;
$$;
