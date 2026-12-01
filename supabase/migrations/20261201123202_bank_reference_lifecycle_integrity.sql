-- Restore the Bank Reference lifecycle used by the authenticated UI and
-- enforce company/tender scope at the database boundary.
begin;

alter table public.bank_reference_requests
  drop constraint if exists bank_reference_requests_status_check;

alter table public.bank_reference_requests
  add constraint bank_reference_requests_status_check
  check (
    status is null
    or status = any (array[
      'pending'::text,
      'draft'::text,
      'requested'::text,
      'processing'::text,
      'received'::text,
      'expired'::text,
      'cancelled'::text
    ])
  );

create or replace function private.enforce_bank_reference_request_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_company_organization_id uuid;
  v_company_active boolean;
  v_tender_organization_id uuid;
  v_tender_company_id uuid;
  v_profile_id uuid;
begin
  v_profile_id := public.current_profile_id();

  if auth.uid() is not null and (
    v_profile_id is null
    or not private.is_company_member(new.company_id)
  ) then
    raise exception 'authenticated company membership is required for bank reference requests'
      using errcode = '42501';
  end if;

  if new.status is null then
    if tg_op = 'UPDATE' then
      new.status := coalesce(old.status, 'pending');
    else
      new.status := 'pending';
    end if;
  end if;

  if new.company_id is null then
    raise exception 'a company is required for every bank reference request or template'
      using errcode = '22023';
  end if;

  select c.organization_id, c.is_active
    into v_company_organization_id, v_company_active
    from public.companies c
   where c.id = new.company_id;

  if v_company_organization_id is null
     or v_company_active is not true
     or v_company_organization_id is distinct from new.organization_id then
    raise exception 'bank reference company must be active and belong to the selected organization'
      using errcode = '42501';
  end if;

  if new.tender_id is not null then
    select t.organization_id, t.company_id
      into v_tender_organization_id, v_tender_company_id
      from public.tenders t
     where t.id = new.tender_id;

    if v_tender_organization_id is null
       or v_tender_organization_id is distinct from new.organization_id
       or v_tender_company_id is distinct from new.company_id then
      raise exception 'linked tender must belong to the same company and organization as the bank reference'
        using errcode = '42501';
    end if;
  end if;

  if new.is_template is true and new.tender_id is not null then
    raise exception 'bank reference templates cannot be linked to a tender'
      using errcode = '22023';
  end if;

  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.requested_by := v_profile_id;
    elsif new.requested_by is null then
      new.requested_by := v_profile_id;
    end if;
  else
    new.requested_by := old.requested_by;
  end if;

  if new.expected_date is not null
     and new.request_date is not null
     and new.expected_date < new.request_date then
    raise exception 'expected date cannot be earlier than request date'
      using errcode = '22023';
  end if;

  if new.status = 'received' and new.received_date is null then
    new.received_date := current_date;
  end if;

  if tg_op = 'UPDATE' and coalesce(old.status, 'pending') is distinct from new.status then
    if not (
      (coalesce(old.status, 'pending') = 'draft' and new.status in ('requested', 'cancelled'))
      or (coalesce(old.status, 'pending') = 'pending' and new.status in ('requested', 'processing', 'received', 'cancelled'))
      or (coalesce(old.status, 'pending') = 'requested' and new.status in ('processing', 'received', 'cancelled'))
      or (coalesce(old.status, 'pending') = 'processing' and new.status in ('received', 'cancelled'))
    ) then
      raise exception 'invalid bank reference status transition: % -> %', coalesce(old.status, 'pending'), new.status
        using errcode = '22023';
    end if;
  end if;

  v_profile_id := coalesce(v_profile_id, public.current_profile_id());

  if tg_op = 'INSERT' then
    insert into public.activity_log (
      organization_id, profile_id, activity_type, entity_type, entity_id, title, description
    ) values (
      new.organization_id, v_profile_id, 'bank_reference.created',
      'bank_reference_request', new.id, 'Bank reference created',
      case when new.is_template then 'Reusable bank reference template created'
           else 'Bank reference request created with status ' || new.status end
    );
  elsif coalesce(old.status, 'pending') is distinct from new.status then
    insert into public.activity_log (
      organization_id, profile_id, activity_type, entity_type, entity_id, title, description
    ) values (
      new.organization_id, v_profile_id, 'bank_reference.status_changed',
      'bank_reference_request', new.id, 'Bank reference status updated',
      coalesce(old.status, 'pending') || ' → ' || new.status
    );
  end if;

  return new;
end;
$function$;

alter function private.enforce_bank_reference_request_integrity() owner to postgres;
revoke all on function private.enforce_bank_reference_request_integrity()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_bank_reference_request_integrity()
  to postgres, authenticated;

drop trigger if exists trg_enforce_bank_reference_request_integrity
  on public.bank_reference_requests;

create trigger trg_enforce_bank_reference_request_integrity
before insert or update on public.bank_reference_requests
for each row execute function private.enforce_bank_reference_request_integrity();

commit;
