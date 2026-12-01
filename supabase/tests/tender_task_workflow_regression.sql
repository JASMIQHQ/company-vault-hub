-- Tender task lifecycle, RLS and assignment regression checks.
-- Run after the tender task migration on isolated staging.

do $$
declare
  v_trigger oid;
  v_assignees oid;
  v_public_assignees oid;
  v_helper_owner name;
  v_helper_config text[];
  v_owner name;
  v_definer boolean;
  v_config text[];
  v_definition text;
begin
  v_trigger := 'private.enforce_procurement_task_integrity()'::regprocedure;
  select pg_get_userbyid(p.proowner), p.prosecdef, p.proconfig,
         lower(regexp_replace(pg_get_functiondef(p.oid), E'\\s+', ' ', 'g'))
    into v_owner, v_definer, v_config, v_definition
    from pg_proc p where p.oid = v_trigger;

  if v_owner <> 'postgres' or v_definer is not true
     or not ('search_path=""' = any(coalesce(v_config, array[]::text[]))) then
    raise exception 'Task integrity trigger must be postgres-owned SECURITY DEFINER with empty search_path';
  end if;

  if position('public.is_org_member' in v_definition) = 0
     or position('private.is_company_member' in v_definition) = 0
     or position('invalid procurement task status transition' in v_definition) = 0
     or position('public.activity_log' in v_definition) = 0
     or position('new.completed_at := now()' in v_definition) = 0
     or position('new.completed_at := old.completed_at' in v_definition) = 0 then
    raise exception 'Task trigger is missing membership, lifecycle, database-owned completion time or audit checks';
  end if;

  if has_function_privilege('authenticated', v_trigger, 'EXECUTE')
     or has_function_privilege('anon', v_trigger, 'EXECUTE')
     or has_function_privilege('service_role', v_trigger, 'EXECUTE') then
    raise exception 'Trigger function must not be directly executable by API roles';
  end if;

  v_assignees := 'private.list_tender_task_assignees_internal(uuid)'::regprocedure;
  v_public_assignees := 'public.list_tender_task_assignees(uuid)'::regprocedure;

  select pg_get_userbyid(proowner), proconfig
    into v_helper_owner, v_helper_config
    from pg_proc where oid=v_assignees;

  if v_helper_owner <> 'postgres'
     or not (select prosecdef from pg_proc where oid=v_assignees)
     or not ('search_path=""' = any(coalesce(v_helper_config, array[]::text[])))
     or (select prosecdef from pg_proc where oid=v_public_assignees) then
    raise exception 'Assignee discovery must use a postgres-owned private definer helper and public invoker wrapper';
  end if;

  if not has_function_privilege('authenticated',v_assignees,'EXECUTE')
     or has_function_privilege('anon',v_assignees,'EXECUTE')
     or has_function_privilege('service_role',v_assignees,'EXECUTE') then
    raise exception 'Private assignee helper must be executable only by authenticated callers with membership validation';
  end if;

  if not has_function_privilege('authenticated',v_public_assignees,'EXECUTE')
     or has_function_privilege('anon',v_public_assignees,'EXECUTE')
     or has_function_privilege('service_role',v_public_assignees,'EXECUTE') then
    raise exception 'Assignee discovery wrapper must be authenticated-only';
  end if;

  if not has_table_privilege('authenticated','public.procurement_tasks','SELECT')
     or not has_table_privilege('authenticated','public.procurement_tasks','INSERT')
     or not has_table_privilege('authenticated','public.procurement_tasks','UPDATE')
     or has_table_privilege('authenticated','public.procurement_tasks','DELETE') then
    raise exception 'Task table must grant authenticated SELECT/INSERT/UPDATE only';
  end if;

  if not exists (
    select 1 from pg_policies where schemaname='public'
      and tablename='procurement_tasks' and policyname='procurement_tasks_company_select' and cmd='SELECT'
  ) or not exists (
    select 1 from pg_policies where schemaname='public'
      and tablename='procurement_tasks' and policyname='procurement_tasks_company_insert' and cmd='INSERT'
  ) or not exists (
    select 1 from pg_policies where schemaname='public'
      and tablename='procurement_tasks' and policyname='procurement_tasks_company_update' and cmd='UPDATE'
  ) then
    raise exception 'Company-scoped task RLS policies are incomplete';
  end if;

  if not exists (
    select 1 from information_schema.columns where table_schema='public'
      and table_name='procurement_tasks' and column_name='created_by'
  ) or not exists (
    select 1 from information_schema.columns where table_schema='public'
      and table_name='procurement_tasks' and column_name='completed_at'
  ) then
    raise exception 'Task creator/completion audit columns are missing';
  end if;
end;
$$;
