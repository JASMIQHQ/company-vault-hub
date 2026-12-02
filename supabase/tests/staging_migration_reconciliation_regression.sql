-- Read-only assertions for staging migration reconciliation.
-- Returns exactly PASS when the current G42 Storage and tender-details boundaries are present.
with checks as (
  select 'legacy_org_scoped_storage_policies_absent'::text as check_name,
    not exists (
      select 1 from pg_policies
      where schemaname='storage' and tablename='objects'
        and policyname in (
          'company_documents_storage_select','company_documents_storage_insert',
          'company_documents_storage_update','company_documents_storage_delete',
          'tender_files_select_org','tender_files_insert_org',
          'tender_files_update_org','tender_files_delete_org',
          'tender_files_storage_select_scoped','tender_files_storage_insert_scoped',
          'tender_files_storage_update_scoped','tender_files_storage_delete_scoped'
        )
    ) as passed
  union all
  select 'five_final_g42_storage_policies_present',
    (select count(*)=5 from pg_policies
      where schemaname='storage' and tablename='objects'
        and policyname in (
          'company_documents_object_select','company_documents_object_insert',
          'tender_files_object_select','tender_files_object_insert','tender_files_object_delete'
        ))
  union all
  select 'company_document_membership_and_owner_guards',
    exists (select 1 from pg_policies where schemaname='storage' and tablename='objects'
      and policyname='company_documents_object_select' and qual ilike '%private.is_company_member%')
    and exists (select 1 from pg_policies where schemaname='storage' and tablename='objects'
      and policyname='company_documents_object_insert'
      and with_check ilike '%private.is_company_member%'
      and with_check ilike '%owner = auth.uid()%')
  union all
  select 'tender_file_company_membership_guard',
    exists (select 1 from pg_policies where schemaname='storage' and tablename='objects'
      and policyname='tender_files_object_select' and qual ilike '%private.is_company_member%')
  union all
  select 'both_document_buckets_private',
    exists (select 1 from storage.buckets where id='company-documents' and public is false)
    and exists (select 1 from storage.buckets where id='tender-files' and public is false)
  union all
  select 'tender_details_column_privileges_match_alias',
    not has_table_privilege('authenticated','public.tenders','UPDATE')
    and has_column_privilege('authenticated','public.tenders','company_id','UPDATE')
    and not has_column_privilege('authenticated','public.tenders','title','UPDATE')
    and not has_column_privilege('authenticated','public.tenders','submission_deadline','UPDATE')
  union all
  select 'tender_details_function_matches_reviewed_source',
    exists (
      select 1 from pg_proc p
      where p.oid='public.update_tender_details(uuid,uuid,timestamp with time zone,jsonb)'::regprocedure
        and pg_get_userbyid(p.proowner)='postgres'
        and p.prosecdef is true
        and 'search_path=""'=any(coalesce(p.proconfig,array[]::text[]))
        and pg_get_functiondef(p.oid) ilike '%private.is_company_member%'
        and pg_get_functiondef(p.oid) ilike '%public.is_org_owner%'
        and pg_get_functiondef(p.oid) ilike '%p_expected_updated_at%'
    )
  union all
  select 'tender_details_rpc_execute_grants_restricted',
    has_function_privilege('authenticated','public.update_tender_details(uuid,uuid,timestamp with time zone,jsonb)','EXECUTE')
    and not has_function_privilege('anon','public.update_tender_details(uuid,uuid,timestamp with time zone,jsonb)','EXECUTE')
    and not has_function_privilege('service_role','public.update_tender_details(uuid,uuid,timestamp with time zone,jsonb)','EXECUTE')
)
select case
  when bool_and(passed) then 'PASS'
  else 'FAIL: ' || string_agg(check_name, ', ' order by check_name) filter (where not passed)
end as result
from checks;
