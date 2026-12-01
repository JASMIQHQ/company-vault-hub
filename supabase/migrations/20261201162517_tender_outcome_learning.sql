-- Company-scoped tender outcome capture for evidence-based bid learning.
begin;

create unique index if not exists tender_outcomes_one_per_tender_uidx
  on public.tender_outcomes (tender_id);

alter table public.tender_outcomes
  drop constraint if exists tender_outcomes_contract_value_nonnegative;
alter table public.tender_outcomes
  add constraint tender_outcomes_contract_value_nonnegative
  check (contract_value is null or contract_value >= 0);

create or replace function private.enforce_tender_outcome_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
  v_company_id uuid;
  v_profile_id uuid;
begin
  if auth.uid() is null then
    raise exception 'authenticated user required to record tender outcomes'
      using errcode = '42501';
  end if;

  v_profile_id := public.current_profile_id();
  if v_profile_id is null then
    raise exception 'active profile required to record tender outcomes'
      using errcode = '42501';
  end if;

  select t.organization_id, t.company_id
    into v_organization_id, v_company_id
    from public.tenders t
   where t.id = new.tender_id;

  if v_organization_id is null
     or not public.is_org_member(v_organization_id)
     or not private.is_company_member(v_company_id) then
    raise exception 'tender outcome must belong to an accessible company and organization'
      using errcode = '42501';
  end if;

  if new.outcome not in ('won','lost','cancelled','withdrawn','pending') then
    raise exception 'unsupported tender outcome'
      using errcode = '22023';
  end if;

  if new.outcome = 'lost' and nullif(trim(new.reason_for_loss), '') is null then
    raise exception 'reason for loss is required when a tender is lost'
      using errcode = '22023';
  end if;

  if new.contract_value is not null and new.contract_value < 0 then
    raise exception 'contract value cannot be negative'
      using errcode = '22023';
  end if;

  new.organization_id := v_organization_id;

  if tg_op = 'INSERT' then
    new.entered_by := auth.uid();
    new.created_at := now();
  else
    if new.tender_id is distinct from old.tender_id then
      raise exception 'tender outcome cannot be moved to another tender'
        using errcode = '22023';
    end if;
    new.entered_by := old.entered_by;
    new.created_at := old.created_at;
  end if;

  new.updated_at := now();

  insert into public.activity_log (
    organization_id, profile_id, activity_type, entity_type, entity_id, title, description
  ) values (
    v_organization_id, v_profile_id,
    case when tg_op = 'INSERT' then 'tender.outcome_recorded' else 'tender.outcome_updated' end,
    'tender_outcome', new.id,
    case when tg_op = 'INSERT' then 'Tender outcome recorded' else 'Tender outcome updated' end,
    'Outcome: ' || new.outcome
  );

  return new;
end;
$function$;

alter function private.enforce_tender_outcome_integrity() owner to postgres;
revoke all on function private.enforce_tender_outcome_integrity()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_tender_outcome_integrity() to postgres;

drop trigger if exists trg_enforce_tender_outcome_integrity on public.tender_outcomes;
create trigger trg_enforce_tender_outcome_integrity
before insert or update on public.tender_outcomes
for each row execute function private.enforce_tender_outcome_integrity();

drop policy if exists tender_outcomes_member_select on public.tender_outcomes;
drop policy if exists tender_outcomes_company_select on public.tender_outcomes;
drop policy if exists tender_outcomes_company_insert on public.tender_outcomes;
drop policy if exists tender_outcomes_company_update on public.tender_outcomes;

create policy tender_outcomes_company_select
  on public.tender_outcomes for select to authenticated
  using (
    organization_id is not null
    and public.is_org_member(organization_id)
    and exists (
      select 1 from public.tenders t
       where t.id = tender_outcomes.tender_id
         and t.organization_id = tender_outcomes.organization_id
         and private.is_company_member(t.company_id)
    )
  );

create policy tender_outcomes_company_insert
  on public.tender_outcomes for insert to authenticated
  with check (
    organization_id is not null
    and public.is_org_member(organization_id)
    and exists (
      select 1 from public.tenders t
       where t.id = tender_outcomes.tender_id
         and t.organization_id = tender_outcomes.organization_id
         and private.is_company_member(t.company_id)
    )
  );

create policy tender_outcomes_company_update
  on public.tender_outcomes for update to authenticated
  using (
    organization_id is not null
    and public.is_org_member(organization_id)
    and exists (
      select 1 from public.tenders t
       where t.id = tender_outcomes.tender_id
         and t.organization_id = tender_outcomes.organization_id
         and private.is_company_member(t.company_id)
    )
  )
  with check (
    organization_id is not null
    and public.is_org_member(organization_id)
    and exists (
      select 1 from public.tenders t
       where t.id = tender_outcomes.tender_id
         and t.organization_id = tender_outcomes.organization_id
         and private.is_company_member(t.company_id)
    )
  );

grant select, insert, update on public.tender_outcomes to authenticated;
revoke delete on public.tender_outcomes from public, anon, authenticated, service_role;

commit;
