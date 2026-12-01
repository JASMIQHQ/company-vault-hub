-- Proposal version allocation, idempotency and privilege-boundary regression checks.
-- Run after both proposal migrations on isolated staging. Runtime two-session
-- concurrency acceptance is tracked separately.

do $$
declare
  v_public oid;
  v_private oid;
  v_table oid;
  v_public_owner name;
  v_public_definer boolean;
  v_public_config text[];
  v_private_owner name;
  v_private_definer boolean;
  v_private_config text[];
  v_public_definition text;
  v_private_definition text;
begin
  v_public := 'public.save_generated_proposal_version(uuid,uuid,text,text)'::regprocedure;
  v_private := 'private.save_generated_proposal_version_internal(uuid,uuid,text,text)'::regprocedure;

  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_public_owner, v_public_definer, v_public_config, v_public_definition
    from pg_proc p where p.oid = v_public;

  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_private_owner, v_private_definer, v_private_config, v_private_definition
    from pg_proc p where p.oid = v_private;

  if v_public_definer is true
     or not ('search_path=""' = any(coalesce(v_public_config, array[]::text[]))) then
    raise exception 'Public proposal RPC must be SECURITY INVOKER with an empty search_path';
  end if;

  if v_private_owner <> 'postgres' or v_private_definer is not true
     or not ('search_path=""' = any(coalesce(v_private_config, array[]::text[]))) then
    raise exception 'Private proposal implementation must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if not has_function_privilege('authenticated', v_public, 'EXECUTE')
     or has_function_privilege('anon', v_public, 'EXECUTE')
     or has_function_privilege('service_role', v_public, 'EXECUTE') then
    raise exception 'Public proposal RPC must be authenticated-only';
  end if;

  if not has_function_privilege('authenticated', v_private, 'EXECUTE')
     or has_function_privilege('anon', v_private, 'EXECUTE')
     or has_function_privilege('service_role', v_private, 'EXECUTE') then
    raise exception 'Private proposal implementation must only be executable by authenticated callers through its authorization checks';
  end if;

  if position('private.save_generated_proposal_version_internal' in v_public_definition) = 0
     or position('auth.uid()' in v_private_definition) = 0
     or position('private.is_company_member' in v_private_definition) = 0
     or position('pg_advisory_xact_lock' in v_private_definition) = 0
     or position('for update of t' in v_private_definition) = 0
     or position('max(gd.version)' in v_private_definition) = 0
     or position('technical_proposal' in v_private_definition) = 0
     or position('payload_hash' in v_private_definition) = 0 then
    raise exception 'Proposal save boundary is missing wrapper, membership, locking, version allocation or idempotency safeguards';
  end if;

  if has_table_privilege('authenticated', 'public.generated_documents', 'INSERT')
     or has_table_privilege('anon', 'public.generated_documents', 'INSERT')
     or has_table_privilege('service_role', 'public.generated_documents', 'INSERT') then
    raise exception 'Proposal creation must go through the atomic RPC, not direct table inserts';
  end if;

  v_table := 'private.generated_document_save_requests'::regclass;
  if not (select c.relrowsecurity from pg_class c where c.oid = v_table) then
    raise exception 'Private proposal idempotency ledger must have RLS enabled';
  end if;

  if not exists (
    select 1 from pg_policies
     where schemaname='private'
       and tablename='generated_document_save_requests'
       and policyname='generated_document_save_requests_deny_api'
  ) then
    raise exception 'Private proposal idempotency ledger must have an explicit deny-all API policy';
  end if;

  if has_table_privilege('authenticated', v_table, 'SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('anon', v_table, 'SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('service_role', v_table, 'SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Proposal idempotency ledger must not be directly accessible to API roles';
  end if;
end;
$$;
