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
  v_storage_file_type text;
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
    select tf.file_type
      into v_storage_file_type
      from public.tender_files tf
     where tf.storage_path = new.storage_path
       and tf.tender_id = new.tender_id
       and tf.organization_id = new.organization_id;

    if v_storage_file_type is null
       or new.storage_path not like
         v_tender_company_id::text || '/' || new.tender_id::text || '/affidavits/' || new.id::text || '/%' then
      raise exception 'affidavit file must be registered under this request and tender'
        using errcode = '42501';
    end if;

    if (new.status = 'prepared' and v_storage_file_type <> 'affidavit_prepared')
       or (new.status in ('signed','submitted') and v_storage_file_type <> 'affidavit_signed') then
      raise exception 'affidavit file type does not match the requested lifecycle stage'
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
    new.prepared_at := old.prepared_at;
    new.signed_by := old.signed_by;
    new.signed_at := old.signed_at;
    new.submitted_by := old.submitted_by;
    new.submitted_at := old.submitted_at;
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

create or replace function private.attach_affidavit_file_internal(
  p_request_id uuid,
  p_status text,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_file_size bigint,
  p_sha256_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
  v_tender_id uuid;
  v_company_id uuid;
  v_tender_organization_id uuid;
  v_current_status text;
  v_current_path text;
  v_profile_id uuid;
  v_bucket_id text;
  v_file_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  v_profile_id := public.current_profile_id();

  select a.organization_id, a.tender_id, t.company_id, t.organization_id, a.status, a.storage_path
    into v_organization_id, v_tender_id, v_company_id, v_tender_organization_id, v_current_status, v_current_path
    from public.affidavit_requests a
    join public.tenders t on t.id = a.tender_id
   where a.id = p_request_id
   for update of a;

  if v_tender_id is null
     or v_tender_organization_id is distinct from v_organization_id
     or not private.is_company_member(v_company_id) then
    raise exception 'affidavit request access denied' using errcode = '42501';
  end if;

  if p_status = v_current_status and p_storage_path = v_current_path then
    select tf.id into v_file_id
      from public.tender_files tf
     where tf.storage_path = p_storage_path
       and tf.tender_id = v_tender_id
       and tf.organization_id = v_organization_id;
    if v_file_id is null then
      raise exception 'previous affidavit file registration could not be recovered' using errcode = 'P0002';
    end if;
    return v_file_id;
  end if;

  if not (
    (v_current_status = 'draft' and p_status = 'prepared' and v_current_path is null)
    or (v_current_status = 'prepared' and p_status = 'signed' and v_current_path is not null and p_storage_path is distinct from v_current_path)
  ) then
    raise exception 'invalid affidavit file attachment transition: % -> %', v_current_status, p_status
      using errcode = '22023';
  end if;

  if nullif(trim(p_file_name), '') is null
     or length(p_file_name) > 255
     or position('/' in p_file_name) > 0
     or p_mime_type is distinct from 'application/pdf'
     or p_file_size is null
     or p_file_size <= 0
     or p_file_size > 20971520
     or p_sha256_hash is null
     or p_sha256_hash !~ ('^[0-9a-f]{64}' || chr(36))
     or p_storage_path is null
     or p_storage_path not like
       v_company_id::text || '/' || v_tender_id::text || '/affidavits/' || p_request_id::text || '/%' then
    raise exception 'affidavit upload metadata or storage path is invalid'
      using errcode = '22023';
  end if;

  select b.id into v_bucket_id
    from storage.buckets b
   where b.name = 'tender-files'
     and b.public is false;

  if v_bucket_id is null or not exists (
    select 1 from storage.objects o
     where o.bucket_id = v_bucket_id
       and o.name = p_storage_path
  ) then
    raise exception 'uploaded affidavit PDF was not found in the private tender-files bucket'
      using errcode = 'P0002';
  end if;

  insert into public.tender_files (
    organization_id, tender_id, file_name, file_type,
    storage_path, mime_type, file_size, sha256_hash, uploaded_by
  )
  values (
    v_organization_id, v_tender_id, p_file_name,
    case when p_status = 'prepared' then 'affidavit_prepared' else 'affidavit_signed' end,
    p_storage_path, p_mime_type, p_file_size, p_sha256_hash, v_profile_id
  )
  returning id into v_file_id;

  update public.affidavit_requests
     set status = p_status,
         storage_path = p_storage_path
   where id = p_request_id;

  return v_file_id;
end;
$function$;

alter function private.attach_affidavit_file_internal(uuid,text,text,text,text,bigint,text) owner to postgres;
revoke all on function private.attach_affidavit_file_internal(uuid,text,text,text,text,bigint,text)
  from public, anon, service_role;
grant execute on function private.attach_affidavit_file_internal(uuid,text,text,text,text,bigint,text)
  to authenticated;

create or replace function public.attach_affidavit_file(
  p_request_id uuid,
  p_status text,
  p_storage_path text,
  p_file_name text,
  p_mime_type text,
  p_file_size bigint,
  p_sha256_hash text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  return private.attach_affidavit_file_internal(
    p_request_id, p_status, p_storage_path, p_file_name,
    p_mime_type, p_file_size, p_sha256_hash
  );
end;
$function$;

alter function public.attach_affidavit_file(uuid,text,text,text,text,bigint,text) owner to postgres;
revoke all on function public.attach_affidavit_file(uuid,text,text,text,text,bigint,text)
  from public, anon, service_role;
grant execute on function public.attach_affidavit_file(uuid,text,text,text,text,bigint,text)
  to authenticated;

commit;
