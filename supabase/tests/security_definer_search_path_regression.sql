-- Read-only proof that authenticated SECURITY DEFINER helpers cannot resolve objects through caller-controlled search_path.
with expected(signature) as (
  values
    ('public.active_tender_count()'),
    ('public.calculate_company_completion(uuid)'),
    ('public.check_duplicate_document(uuid,text)'),
    ('public.current_role_id()'),
    ('public.document_exists(text)'),
    ('public.expiring_document_count(integer)'),
    ('public.get_dashboard_summary(uuid)'),
    ('public.get_organization_dashboard_stats(uuid)'),
    ('public.organization_document_count()'),
    ('public.verified_document_count()')
),
checks as (
  select
    e.signature,
    p.oid is not null
      and p.prosecdef is true
      and pg_get_userbyid(p.proowner) = 'postgres'
      and 'search_path=""' = any(coalesce(p.proconfig, array[]::text[]))
      and not has_function_privilege('anon', p.oid, 'EXECUTE')
      and has_function_privilege('authenticated', p.oid, 'EXECUTE') as passed
  from expected e
  left join pg_proc p on p.oid = to_regprocedure(e.signature)
)
select case
  when count(*) = 10 and bool_and(passed) then 'PASS'
  else 'FAIL: ' || string_agg(signature, ', ' order by signature) filter (where not passed)
end as result
from checks;
