-- Bank Reference lifecycle and scope integrity catalog regression checks.
-- Runtime transition and cross-company acceptance is exercised with rollback-only
-- QA fixtures on isolated staging.

do $$
declare
  v_trigger oid;
  v_owner name;
  v_definer boolean;
  v_config text[];
  v_definition text;
  v_constraint text;
begin
  select pg_get_constraintdef(oid)
    into v_constraint
    from pg_constraint
   where conrelid = 'public.bank_reference_requests'::regclass
     and conname = 'bank_reference_requests_status_check';

  if v_constraint is null then
    raise exception 'Bank Reference status constraint is missing';
  end if;

  if position('pending' in v_constraint) = 0
     or position('draft' in v_constraint) = 0
     or position('requested' in v_constraint) = 0
     or position('processing' in v_constraint) = 0
     or position('received' in v_constraint) = 0
     or position('expired' in v_constraint) = 0
     or position('cancelled' in v_constraint) = 0 then
    raise exception 'Bank Reference lifecycle status contract is incomplete: %', v_constraint;
  end if;

  v_trigger := 'private.enforce_bank_reference_request_integrity()'::regprocedure;
  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_owner, v_definer, v_config, v_definition
    from pg_proc p where p.oid = v_trigger;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config, array[]::text[]))) then
    raise exception 'Bank Reference integrity trigger must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if has_function_privilege('anon', v_trigger, 'EXECUTE')
     or has_function_privilege('service_role', v_trigger, 'EXECUTE') then
    raise exception 'Bank Reference trigger function must not be exposed to anon or service_role';
  end if;

  if position('public.companies' in v_definition) = 0
     or position('public.tenders' in v_definition) = 0
     or position('company and organization' in v_definition) = 0
     or position('private.is_company_member' in v_definition) = 0
     or position('new.requested_by := v_profile_id' in v_definition) = 0
     or position('new.requested_by := old.requested_by' in v_definition) = 0
     or position('invalid bank reference status transition' in v_definition) = 0
     or position('public.activity_log' in v_definition) = 0 then
    raise exception 'Bank Reference integrity trigger is missing scope, transition or audit checks';
  end if;

  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'public.bank_reference_requests'::regclass
       and tgname = 'trg_enforce_bank_reference_request_integrity'
       and not tgisinternal
  ) then
    raise exception 'Bank Reference integrity trigger is not attached to the table';
  end if;

  if not exists (
    select 1 from pg_policies
     where schemaname='public'
       and tablename='bank_reference_requests'
       and policyname='bank_reference_requests_company_access'
       and cmd='ALL'
  ) then
    raise exception 'Existing company-scoped Bank Reference RLS policy is missing';
  end if;
end;
$$;
