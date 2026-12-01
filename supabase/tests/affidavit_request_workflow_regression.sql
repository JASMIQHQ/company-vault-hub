-- Affidavit request lifecycle, private-file and authorization regression checks.
-- Runtime tests use rollback-only authenticated QA fixtures on isolated staging.

do $$
declare
  v_trigger oid;
  v_helper oid;
  v_wrapper oid;
  v_owner name;
  v_definer boolean;
  v_config text[];
  v_definition text;
  v_bucket_public boolean;
  v_bucket_limit bigint;
  v_mimes text[];
begin
  v_trigger := 'private.enforce_affidavit_request_integrity()'::regprocedure;
  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_owner, v_definer, v_config, v_definition
    from pg_proc p where p.oid=v_trigger;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config,array[]::text[]))) then
    raise exception 'Affidavit trigger must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if has_function_privilege('authenticated',v_trigger,'EXECUTE')
     or has_function_privilege('anon',v_trigger,'EXECUTE')
     or has_function_privilege('service_role',v_trigger,'EXECUTE') then
    raise exception 'Affidavit trigger function must not be directly executable by API roles';
  end if;

  if position('private.is_company_member' in v_definition) = 0
     or position('public.tender_files' in v_definition) = 0
     or position('affidavits/' in v_definition) = 0
     or position('affidavit_prepared' in v_definition) = 0
     or position('affidavit_signed' in v_definition) = 0
     or position('invalid affidavit status transition' in v_definition) = 0
     or position('new.prepared_at := old.prepared_at' in v_definition) = 0
     or position('new.signed_at := old.signed_at' in v_definition) = 0
     or position('new.submitted_at := old.submitted_at' in v_definition) = 0
     or position('public.activity_log' in v_definition) = 0 then
    raise exception 'Affidavit trigger is missing tenant, file-link, lifecycle or audit safeguards';
  end if;

  v_helper := 'private.attach_affidavit_file_internal(uuid,text,text,text,text,bigint,text)'::regprocedure;
  v_wrapper := 'public.attach_affidavit_file(uuid,text,text,text,text,bigint,text)'::regprocedure;

  select pg_get_userbyid(proowner), prosecdef, proconfig
    into v_owner, v_definer, v_config
    from pg_proc where oid=v_helper;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config,array[]::text[]))) then
    raise exception 'Affidavit file helper must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  select lower(regexp_replace(pg_get_functiondef(v_helper), E'\\s+', ' ', 'g'))
    into v_definition;

  if position('p_mime_type is distinct from' in v_definition) = 0
     or position('p_file_size is null' in v_definition) = 0
     or position('p_sha256_hash is null' in v_definition) = 0
     or position('p_storage_path is null' in v_definition) = 0 then
    raise exception 'Affidavit file helper must reject null upload metadata';
  end if;

  if (select prosecdef from pg_proc where oid=v_wrapper) then
    raise exception 'Public affidavit file RPC must be SECURITY INVOKER';
  end if;

  if not has_function_privilege('authenticated',v_helper,'EXECUTE')
     or has_function_privilege('anon',v_helper,'EXECUTE')
     or has_function_privilege('service_role',v_helper,'EXECUTE') then
    raise exception 'Private affidavit file helper must be authenticated-only';
  end if;

  if not has_function_privilege('authenticated',v_wrapper,'EXECUTE')
     or has_function_privilege('anon',v_wrapper,'EXECUTE')
     or has_function_privilege('service_role',v_wrapper,'EXECUTE') then
    raise exception 'Affidavit file RPC must be authenticated-only';
  end if;

  if not has_table_privilege('authenticated','public.affidavit_requests','SELECT')
     or not has_table_privilege('authenticated','public.affidavit_requests','INSERT')
     or not has_table_privilege('authenticated','public.affidavit_requests','UPDATE')
     or has_table_privilege('authenticated','public.affidavit_requests','DELETE') then
    raise exception 'Affidavit requests must grant authenticated SELECT/INSERT/UPDATE only';
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public'
      and tablename='affidavit_requests' and policyname='affidavit_requests_company_access' and cmd='ALL'
  ) then
    raise exception 'Existing tender-company affidavit RLS policy is missing';
  end if;

  select public, file_size_limit, allowed_mime_types
    into v_bucket_public, v_bucket_limit, v_mimes
    from storage.buckets where id='tender-files';

  if v_bucket_public is distinct from false
     or v_bucket_limit > 20971520
     or not ('application/pdf' = any(coalesce(v_mimes,array[]::text[]))) then
    raise exception 'Tender-files bucket must remain private, <=20MB and PDF-enabled';
  end if;

  if not exists (
    select 1 from information_schema.columns where table_schema='public'
      and table_name='affidavit_requests' and column_name='signed_by'
  ) or not exists (
    select 1 from information_schema.columns where table_schema='public'
      and table_name='affidavit_requests' and column_name='submitted_by'
  ) then
    raise exception 'Affidavit signatory/submission attribution columns are missing';
  end if;
end;
$$;
