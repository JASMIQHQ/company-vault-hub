-- Enable a tender-scoped affidavit lifecycle backed by private tender-file storage.
begin;

alter table public.affidavit_requests
  add column if not exists prepared_at timestamptz,
  add column if not exists signed_at timestamptz,
  add column if not exists submitted_at timestamptz,
  add column if not exists signed_by uuid references public.profiles(id) on delete set null,
  add column if not exists submitted_by uuid references public.profiles(id) on delete set null;

create or replace function private.enforce_affidavit_request_integrity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_tender_organization_id uuid;
  v_tender_company_id uuid;
  v_profile_id uuid;
  v_storage_file_exists boolean;
begin
  v_profile_id := public.current_profile_id();

  if new.status is null then
    if tg_op = 'UPDATE' then
      new.status := coalesce(old.status, 'draft');
    else
      new.status := 'draft';
    end if;
  end if;

  if v_profile_id is null then
    raise exception 'authenticated profile is required to manage an affidavit request'
      using errcode = '42501';
  end if;

  if nullif(trim(new.affidavit_type), '') is null
     or length(new.affidavit_type) > 120 then
    raise exception 'affidavit type is required and must be 120 characters or fewer'
      using errcode = '22023';
  end if;

  select t.organization_id, t.company_id
    into v_tender_organization_id, v_tender_company_id
    from public.tenders t
   where t.id = new.tender_id;

  if v_tender_organization_id is null
     or v_tender_organization_id is distinct from new.organization_id
     or not private.is_company_member(v_tender_company_id) then
    raise exception 'affidavit tender must belong to a company accessible in the selected organization'
      using errcode = '42501';
  end if;

  if new.storage_path is not null then
    select exists (
      select 1
        from public.tender_files tf
       where tf.storage_path = new.storage_path
         and tf.tender_id = new.tender_id
         and tf.organization_id = new.organization_id
    ) into v_storage_file_exists;

    if not v_storage_file_exists then
      raise exception 'affidavit file must be registered against the same tender and organization'
        using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.status, 'draft') <> 'draft' or new.storage_path is not null then
      raise exception 'new affidavit requests must begin as draft without an uploaded file'
        using errcode = '22023';
    end if;

    new.status := 'draft';
    new.prepared_by := v_profile_id;
    new.prepared_at := null;
    new.signed_at := null;
    new.submitted_at := null;
    new.signed_by := null;
    new.submitted_by := null;
    new.updated_at := now();

    insert into public.activity_log (
      organization_id, profile_id, activity_type, entity_type, entity_id, title, description
    ) values (
      new.organization_id, v_profile_id, 'affidavit.created',
      'affidavit_request', new.id, 'Affidavit request created', new.affidavit_type
    );
  else
    if new.organization_id is distinct from old.organization_id
       or new.tender_id is distinct from old.tender_id
       or new.affidavit_type is distinct from old.affidavit_type then
      raise exception 'affidavit request identity and tender scope cannot be changed'
        using errcode = '22023';
    end if;

    new.prepared_by := old.prepared_by;
    new.signed_by := old.signed_by;
    new.submitted_by := old.submitted_by;
    new.updated_at := now();

    if coalesce(old.status, 'draft') = 'submitted' and (
      new.status is distinct from old.status
      or new.storage_path is distinct from old.storage_path
    ) then
      raise exception 'submitted affidavit requests are final'
        using errcode = '22023';
    end if;

    if new.status is distinct from coalesce(old.status, 'draft') then
      if coalesce(old.status, 'draft') = 'draft' and new.status = 'prepared'
         and new.storage_path is not null
         and new.storage_path is distinct from old.storage_path then
        new.prepared_at := now();
      elsif coalesce(old.status, 'draft') = 'prepared' and new.status = 'signed'
         and new.storage_path is not null
         and new.storage_path is distinct from old.storage_path then
        new.signed_at := now();
        new.signed_by := v_profile_id;
      elsif coalesce(old.status, 'draft') = 'signed' and new.status = 'submitted'
         and new.storage_path is not distinct from old.storage_path
         and new.storage_path is not null then
        new.submitted_at := now();
        new.submitted_by := v_profile_id;
      else
        raise exception 'invalid affidavit status transition: % -> %', coalesce(old.status, 'draft'), new.status
          using errcode = '22023';
      end if;
    elsif new.storage_path is distinct from old.storage_path then
      raise exception 'affidavit files can only change during prepared or signed transitions'
        using errcode = '22023';
    end if;

    if new.status in ('prepared','signed','submitted') and new.storage_path is null then
      raise exception 'prepared, signed and submitted affidavits require a registered PDF'
        using errcode = '22023';
    end if;

    if coalesce(old.status, 'draft') is distinct from new.status then
      insert into public.activity_log (
        organization_id, profile_id, activity_type, entity_type, entity_id, title, description
      ) values (
        new.organization_id, v_profile_id, 'affidavit.status_changed',
        'affidavit_request', new.id, 'Affidavit status updated',
        coalesce(old.status, 'draft') || ' → ' || new.status
      );
    end if;
  end if;

  return new;
end;
$function$;

alter function private.enforce_affidavit_request_integrity() owner to postgres;
revoke all on function private.enforce_affidavit_request_integrity()
  from public, anon, authenticated, service_role;
grant execute on function private.enforce_affidavit_request_integrity()
  to postgres, authenticated;

drop trigger if exists trg_enforce_affidavit_request_integrity
  on public.affidavit_requests;
create trigger trg_enforce_affidavit_request_integrity
before insert or update on public.affidavit_requests
for each row execute function private.enforce_affidavit_request_integrity();

grant select, insert, update on table public.affidavit_requests to authenticated;
revoke delete on table public.affidavit_requests from public, anon, authenticated, service_role;

commit;
