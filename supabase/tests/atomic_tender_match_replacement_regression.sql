-- Atomic tender matcher persistence regression checks.
-- Run after the atomic replacement migration on isolated staging.
-- This catalog/contract suite is read-only. Transaction rollback, cross-company
-- fixture rejection and service-role execution require the separate controlled
-- runtime acceptance run described in the PR.

do $$
declare
  v_oid oid;
  v_owner name;
  v_definer boolean;
  v_config text[];
  v_definition text;
begin
  v_oid := 'public.replace_tender_evidence_match_results(uuid,jsonb)'::regprocedure;

  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_owner, v_definer, v_config, v_definition
    from pg_proc p
   where p.oid = v_oid;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config, array[]::text[]))) then
    raise exception 'Matcher replacement RPC must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if has_function_privilege('anon', v_oid, 'EXECUTE')
     or has_function_privilege('authenticated', v_oid, 'EXECUTE')
     or not has_function_privilege('service_role', v_oid, 'EXECUTE') then
    raise exception 'Matcher replacement RPC must be service_role-only';
  end if;

  if position('auth.role()' in v_definition) = 0
     or position('service_role' in v_definition) = 0
     or position('for update of t' in v_definition) = 0
     or position('jsonb_array_elements' in v_definition) = 0
     or position('duplicate requirement ids' in v_definition) = 0
     or position('foreign or missing requirement' in v_definition) = 0
     or position('candidate evidence must belong to the tender company' in v_definition) = 0
     or position('current high-confidence verified fact' in v_definition) = 0
     or position('delete from public.compliance_matches' in v_definition) = 0
     or position('update public.tender_requirements' in v_definition) = 0
     or position('insert into public.compliance_matches' in v_definition) = 0
     or position('where nullif(item->>''matched_document_id'', '''') is not null' in v_definition) = 0 then
    raise exception 'Matcher RPC is missing one or more validation or atomic replacement guarantees';
  end if;

  if position('update public.tenders' in v_definition) = 0
     or position('matching_review' in v_definition) = 0
     or position('compliance_percentage' in v_definition) = 0 then
    raise exception 'Matcher RPC must update tender readiness summary inside the transaction';
  end if;

  if exists (
    select 1
      from pg_proc p
     where p.oid = v_oid
       and p.proconfig is null
  ) then
    raise exception 'Matcher RPC must have an explicit secure search_path';
  end if;
end;
$$;
