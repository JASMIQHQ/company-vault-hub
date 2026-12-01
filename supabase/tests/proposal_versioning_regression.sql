-- Proposal version allocation and idempotency regression checks.
-- Run after the proposal versioning migration on isolated staging.
-- This catalog/contract suite is read-only. Concurrent saves and retry replay
-- must also be exercised with two authenticated staging sessions.

do $$
declare
  v_function oid;
  v_table oid;
  v_owner name;
  v_definer boolean;
  v_config text[];
  v_definition text;
begin
  v_function := 'public.save_generated_proposal_version(uuid,uuid,text,text)'::regprocedure;

  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_owner, v_definer, v_config, v_definition
    from pg_proc p
   where p.oid = v_function;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config, array[]::text[]))) then
    raise exception 'Proposal save RPC must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if not has_function_privilege('authenticated', v_function, 'EXECUTE')
     or has_function_privilege('anon', v_function, 'EXECUTE')
     or has_function_privilege('service_role', v_function, 'EXECUTE') then
    raise exception 'Proposal save RPC must be authenticated-only';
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

  if has_table_privilege('authenticated', v_table, 'SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('anon', v_table, 'SELECT,INSERT,UPDATE,DELETE')
     or has_table_privilege('service_role', v_table, 'SELECT,INSERT,UPDATE,DELETE') then
    raise exception 'Proposal idempotency ledger must not be directly accessible to API roles';
  end if;

  if position('auth.uid()' in v_definition) = 0
     or position('private.is_company_member' in v_definition) = 0
     or position('pg_advisory_xact_lock' in v_definition) = 0
     or position('for update of t' in v_definition) = 0
     or position('max(gd.version)' in v_definition) = 0
     or position('technical_proposal' in v_definition) = 0
     or position('payload_hash' in v_definition) = 0
     or position('approved' in v_definition) = 0 then
    raise exception 'Proposal save RPC is missing membership, locking, version allocation or idempotency safeguards';
  end if;
end;
$$;
