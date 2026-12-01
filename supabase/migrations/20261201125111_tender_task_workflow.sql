-- Secure tender task lifecycle, company-scoped assignment and assignee discovery.
begin;

alter table public.procurement_tasks
  add column if not exists created_by uuid references public.profiles(id) on delete set null,
  add column if not exists completed_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table public.procurement_tasks
  drop constraint if exists procurement_tasks_status_check;
alter table public.procurement_tasks
  add constraint procurement_tasks_status_check
  check (status is null or status = any (array['pending','in_progress','completed','cancelled']::text[]));

alter table public.procurement_tasks
  drop constraint if exists procurement_tasks_priority_check;
alter table public.procurement_tasks
  add constraint procurement_tasks_priority_check
  check (priority is null or priority = any (array['low','normal','high','urgent']::text[]));

alter table public.procurement_tasks
  drop constraint if exists procurement_tasks_assigned_to_fkey;
alter table public.procurement_tasks
  add constraint procurement_tasks_assigned_to_fkey
  foreign key (assigned_to) references public.profiles(id) on delete set null not valid;
alter table public.procurement_tasks
  validate constraint procurement_tasks_assigned_to_fkey;

create or replace function private.enforce_procurement_task_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile_id uuid;
  v_tender_organization_id uuid;
  v_tender_company_id uuid;
  v_audit_description text;
begin
  v_profile_id := public.current_profile_id();

  if v_profile_id is null or new.organization_id is null
     or not public.is_org_member(new.organization_id) then
    raise exception 'active organization membership is required to manage this task'
      using errcode = '42501';
  end if;

  if nullif(trim(new.task), '') is null or length(new.task) > 1000 then
    raise exception 'task description is required and must be 1000 characters or fewer'
      using errcode = '22023';
  end if;

  if new.status is null then
    if tg_op = 'UPDATE' then
      new.status := coalesce(old.status, 'pending');
    else
      new.status := 'pending';
    end if;
  end if;

  if new.priority is null then
    if tg_op = 'UPDATE' then
      new.priority := coalesce(old.priority, 'normal');
    else
      new.priority := 'normal';
    end if;
  end if;

  if new.tender_id is not null then
    select t.organization_id, t.company_id
      into v_tender_organization_id, v_tender_company_id
      from public.tenders t
     where t.id = new.tender_id;

    if v_tender_organization_id is null
       or v_tender_organization_id is distinct from new.organization_id
       or not private.is_company_member(v_tender_company_id) then
      raise exception 'task tender must belong to a company accessible in the selected organization'
        using errcode = '42501';
    end if;
  end if;

  if new.assigned_to is not null then
    if new.tender_id is null then
      if not exists (
        select 1
          from public.organization_members om
          join public.profiles p on p.id = om.profile_id
         where om.organization_id = new.organization_id
           and om.profile_id = new.assigned_to
           and p.status::text = 'active'
      ) then
        raise exception 'task assignee must be an active member of the organization'
          using errcode = '42501';
      end if;
    else
      if not exists (
        select 1
          from public.company_members cm
          join public.companies c
            on c.id = cm.company_id
           and c.organization_id = cm.organization_id
           and c.is_active is true
          join public.organization_members om
            on om.organization_id = cm.organization_id
           and om.profile_id = cm.profile_id
          join public.profiles p on p.id = cm.profile_id
         where cm.company_id = v_tender_company_id
           and cm.organization_id = new.organization_id
           and cm.profile_id = new.assigned_to
           and p.status::text = 'active'
           and (
             cm.membership_source = 'explicit'
             or (cm.membership_source = 'owner' and om.is_owner is true)
           )
      ) then
        raise exception 'task assignee must be an active member of the tender company'
          using errcode = '42501';
      end if;
    end if;
  end if;

  if tg_op = 'INSERT' then
    new.created_by := v_profile_id;
    new.updated_at := now();
    if new.status = 'completed' then
      new.completed_at := now();
    else
      new.completed_at := null;
    end if;

    insert into public.activity_log (
      organization_id, profile_id, activity_type, entity_type, entity_id, title, description
    ) values (
      new.organization_id, v_profile_id, 'procurement_task.created',
      'procurement_task', new.id, 'Tender task created', new.task
    );
  else
    new.created_by := old.created_by;
    new.updated_at := now();

    if coalesce(old.status, 'pending') is distinct from new.status then
      if not (
        (coalesce(old.status, 'pending') = 'pending' and new.status in ('in_progress','completed','cancelled'))
        or (coalesce(old.status, 'pending') = 'in_progress' and new.status in ('pending','completed','cancelled'))
        or (coalesce(old.status, 'pending') = 'completed' and new.status = 'in_progress')
        or (coalesce(old.status, 'pending') = 'cancelled' and new.status = 'pending')
      ) then
        raise exception 'invalid procurement task status transition: % -> %', coalesce(old.status, 'pending'), new.status
          using errcode = '22023';
      end if;
    end if;

    if new.status = 'completed' then
      if coalesce(old.status, 'pending') is distinct from 'completed' then
        new.completed_at := now();
      else
        new.completed_at := old.completed_at;
      end if;
    else
      new.completed_at := null;
    end if;

    if coalesce(old.status, 'pending') is distinct from new.status
       or old.assigned_to is distinct from new.assigned_to
       or old.due_date is distinct from new.due_date then
      v_audit_description :=
        case when coalesce(old.status, 'pending') is distinct from new.status
          then 'Status: ' || coalesce(old.status, 'pending') || ' → ' || new.status
          else '' end;
      if old.assigned_to is distinct from new.assigned_to then
        v_audit_description := concat_ws('; ', nullif(v_audit_description, ''),
          'Assignee changed');
      end if;
      if old.due_date is distinct from new.due_date then
        v_audit_description := concat_ws('; ', nullif(v_audit_description, ''),
          'Due date changed');
      end if;

      insert into public.activity_log (
        organization_id, profile_id, activity_type, entity_type, entity_id, title, description
      ) values (
        new.organization_id, v_profile_id, 'procurement_task.updated',
        'procurement_task', new.id, 'Tender task updated', v_audit_description
      );
    end if;
  end if;

  return new;
end;
$function$;

alter function private.enforce_procurement_task_integrity() owner to postgres;
revoke all on function private.enforce_procurement_task_integrity()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_procurement_task_integrity()
  to postgres, authenticated;

drop trigger if exists trg_enforce_procurement_task_integrity
  on public.procurement_tasks;
create trigger trg_enforce_procurement_task_integrity
before insert or update on public.procurement_tasks
for each row execute function private.enforce_procurement_task_integrity();

drop policy if exists procurement_tasks_member_select on public.procurement_tasks;
drop policy if exists procurement_tasks_company_select on public.procurement_tasks;
drop policy if exists procurement_tasks_company_insert on public.procurement_tasks;
drop policy if exists procurement_tasks_company_update on public.procurement_tasks;

create policy procurement_tasks_company_select
  on public.procurement_tasks for select to authenticated
  using (
    organization_id is not null
    and public.is_org_member(organization_id)
    and (
      tender_id is null
      or exists (
        select 1 from public.tenders t
         where t.id = procurement_tasks.tender_id
           and t.organization_id = procurement_tasks.organization_id
           and private.is_company_member(t.company_id)
      )
    )
  );

create policy procurement_tasks_company_insert
  on public.procurement_tasks for insert to authenticated
  with check (
    organization_id is not null
    and public.is_org_member(organization_id)
    and (
      tender_id is null
      or exists (
        select 1 from public.tenders t
         where t.id = procurement_tasks.tender_id
           and t.organization_id = procurement_tasks.organization_id
           and private.is_company_member(t.company_id)
      )
    )
  );

create policy procurement_tasks_company_update
  on public.procurement_tasks for update to authenticated
  using (
    organization_id is not null
    and public.is_org_member(organization_id)
    and (
      tender_id is null
      or exists (
        select 1 from public.tenders t
         where t.id = procurement_tasks.tender_id
           and t.organization_id = procurement_tasks.organization_id
           and private.is_company_member(t.company_id)
      )
    )
  )
  with check (
    organization_id is not null
    and public.is_org_member(organization_id)
    and (
      tender_id is null
      or exists (
        select 1 from public.tenders t
         where t.id = procurement_tasks.tender_id
           and t.organization_id = procurement_tasks.organization_id
           and private.is_company_member(t.company_id)
      )
    )
  );

grant select, insert, update on table public.procurement_tasks to authenticated;
revoke delete on table public.procurement_tasks from public, anon, authenticated, service_role;

create or replace function private.list_tender_task_assignees_internal(p_tender_id uuid)
returns table(profile_id uuid, display_name text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_company_id uuid;
  v_organization_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  select t.company_id, t.organization_id
    into v_company_id, v_organization_id
    from public.tenders t
   where t.id = p_tender_id;

  if v_company_id is null or not private.is_company_member(v_company_id) then
    raise exception 'tender access denied' using errcode = '42501';
  end if;

  return query
  select p.id,
         coalesce(nullif(p.display_name, ''), nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''))
    from public.company_members cm
    join public.companies c
      on c.id = cm.company_id
     and c.organization_id = cm.organization_id
     and c.is_active is true
    join public.organization_members om
      on om.organization_id = cm.organization_id
     and om.profile_id = cm.profile_id
    join public.profiles p on p.id = cm.profile_id
   where cm.company_id = v_company_id
     and cm.organization_id = v_organization_id
     and p.status::text = 'active'
     and (
       cm.membership_source = 'explicit'
       or (cm.membership_source = 'owner' and om.is_owner is true)
     )
   order by coalesce(nullif(p.display_name, ''), nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''));
end;
$function$;

alter function private.list_tender_task_assignees_internal(uuid) owner to postgres;
revoke all on function private.list_tender_task_assignees_internal(uuid)
  from public, anon, service_role;
grant execute on function private.list_tender_task_assignees_internal(uuid)
  to authenticated;

create or replace function public.list_tender_task_assignees(p_tender_id uuid)
returns table(profile_id uuid, display_name text)
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  return query
  select a.profile_id, a.display_name
    from private.list_tender_task_assignees_internal(p_tender_id) a;
end;
$function$;

alter function public.list_tender_task_assignees(uuid) owner to postgres;
revoke all on function public.list_tender_task_assignees(uuid)
  from public, anon, service_role;
grant execute on function public.list_tender_task_assignees(uuid)
  to authenticated;

commit;
