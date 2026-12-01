-- G43 tender-compliance trigger authorization regression checks.
-- Run after the G43 migration on isolated staging. This file is read-only:
-- it validates function ownership, execution grants, trigger wiring and
-- preservation of the public membership guard. Runtime DML acceptance must
-- additionally use controlled staging tender fixtures before deployment.

do $$
declare
  v_helper_oid oid;
  v_helper_owner name;
  v_helper_definer boolean;
  v_helper_config text[];
  v_trigger_oid oid;
  v_trigger_owner name;
  v_trigger_definer boolean;
  v_trigger_config text[];
  v_trigger_definition text;
  v_trigger_function text;
  v_public_calculator text;
begin
  v_helper_oid := 'private.refresh_tender_compliance_aggregate(uuid)'::regprocedure;
  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig
    into v_helper_owner, v_helper_definer, v_helper_config
    from pg_proc p
   where p.oid = v_helper_oid;

  if v_helper_owner <> 'postgres' or v_helper_definer is true
     or not ('search_path=""' = any(coalesce(v_helper_config, array[]::text[]))) then
    raise exception 'Private aggregate helper must be postgres-owned, SECURITY INVOKER and use an empty search_path';
  end if;

  if has_function_privilege('anon', v_helper_oid, 'EXECUTE')
     or has_function_privilege('authenticated', v_helper_oid, 'EXECUTE')
     or has_function_privilege('service_role', v_helper_oid, 'EXECUTE') then
    raise exception 'Private aggregate helper must not be directly executable by browser or service roles';
  end if;

  if not has_function_privilege('postgres', v_helper_oid, 'EXECUTE') then
    raise exception 'Postgres must retain execute access to the private aggregate helper';
  end if;

  v_trigger_oid := 'public.refresh_compliance()'::regprocedure;
  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_trigger_owner, v_trigger_definer, v_trigger_config, v_trigger_function
    from pg_proc p
   where p.oid = v_trigger_oid;

  if v_trigger_owner <> 'postgres' or v_trigger_definer is not true
     or not ('search_path=""' = any(coalesce(v_trigger_config, array[]::text[]))) then
    raise exception 'Compliance trigger must remain postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if position('private.refresh_tender_compliance_aggregate' in v_trigger_function) = 0
     or position('app.trusted_internal_call' in v_trigger_function) > 0
     or position('public.calculate_tender_compliance' in v_trigger_function) > 0 then
    raise exception 'Compliance trigger must call only the private aggregate helper, not a caller-settable trusted GUC or public calculator';
  end if;

  select lower(pg_get_functiondef('public.calculate_tender_compliance(uuid)'::regprocedure))
    into v_public_calculator;

  if position('private.is_company_member' in v_public_calculator) = 0
     or position('forbidden' in v_public_calculator) = 0 then
    raise exception 'Public compliance calculator must retain its company-membership guard';
  end if;

  if not has_function_privilege('authenticated',
       'public.calculate_tender_compliance(uuid)'::regprocedure, 'EXECUTE') then
    raise exception 'Authenticated members must retain access to the guarded public calculator';
  end if;

  select pg_get_triggerdef(t.oid)
    into v_trigger_definition
    from pg_trigger t
   where t.tgrelid = 'public.tender_requirements'::regclass
     and t.tgname = 'trg_refresh_compliance'
     and not t.tgisinternal;

  if v_trigger_definition is null
     or position('AFTER' in upper(v_trigger_definition)) = 0 then
    raise exception 'Requirement compliance refresh trigger is missing';
  end if;
end;
$$;
