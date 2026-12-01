-- Keep the PostgREST-facing proposal RPC SECURITY INVOKER.
-- The authorization-checked privileged implementation lives in private.
begin;

create or replace function private.save_generated_proposal_version_internal(
  p_request_id uuid,
  p_tender_id uuid,
  p_title text,
  p_content_markdown text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_profile_id uuid;
  v_organization_id uuid;
  v_company_id uuid;
  v_company_active boolean;
  v_payload_hash text;
  v_existing_org uuid;
  v_existing_tender uuid;
  v_existing_creator uuid;
  v_existing_hash text;
  v_document_id uuid;
  v_version integer;
  v_approved boolean;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  if p_request_id is null or p_tender_id is null
     or nullif(trim(p_title), '') is null
     or nullif(trim(p_content_markdown), '') is null then
    raise exception 'request ID, tender, title and proposal content are required' using errcode = '22023';
  end if;

  v_profile_id := public.current_profile_id();
  if v_profile_id is null then
    raise exception 'profile not found' using errcode = '42501';
  end if;

  -- Serialize reuse of a request ID even if a client accidentally submits it
  -- against two different tenders at the same time.
  perform pg_advisory_xact_lock(hashtextextended(p_request_id::text, 0));

  select t.organization_id, t.company_id, c.is_active
    into v_organization_id, v_company_id, v_company_active
    from public.tenders t
    join public.companies c
      on c.id = t.company_id
     and c.organization_id = t.organization_id
   where t.id = p_tender_id
   for update of t;

  if v_organization_id is null or v_company_id is null
     or v_company_active is not true
     or not private.is_company_member(v_company_id) then
    raise exception 'tender not found or company access denied' using errcode = '42501';
  end if;

  v_payload_hash := encode(
    extensions.digest(
      convert_to(p_title || chr(31) || p_content_markdown || chr(31) || 'technical_proposal', 'UTF8'),
      'sha256'
    ),
    'hex'
  );

  select r.organization_id, r.tender_id, r.created_by, r.payload_hash,
         r.generated_document_id
    into v_existing_org, v_existing_tender, v_existing_creator, v_existing_hash,
         v_document_id
    from private.generated_document_save_requests r
   where r.request_id = p_request_id;

  if found then
    if v_existing_org is distinct from v_organization_id
       or v_existing_tender is distinct from p_tender_id
       or v_existing_creator is distinct from v_profile_id
       or v_existing_hash is distinct from v_payload_hash then
      raise exception 'request ID was already used for a different proposal payload' using errcode = '23505';
    end if;

    select gd.version, gd.approved
      into v_version, v_approved
      from public.generated_documents gd
     where gd.id = v_document_id
       and gd.organization_id = v_organization_id
       and gd.tender_id = p_tender_id
       and gd.document_type = 'technical_proposal';

    if v_version is null then
      raise exception 'saved proposal version could not be recovered' using errcode = 'P0002';
    end if;

    return jsonb_build_object(
      'id', v_document_id,
      'version', v_version,
      'approved', coalesce(v_approved, false),
      'reused', true
    );
  end if;

  select coalesce(max(gd.version), 0) + 1
    into v_version
    from public.generated_documents gd
   where gd.organization_id = v_organization_id
     and gd.tender_id = p_tender_id
     and gd.document_type = 'technical_proposal';

  insert into public.generated_documents (
    organization_id, tender_id, created_by, document_type,
    title, content_markdown, version, approved
  )
  values (
    v_organization_id, p_tender_id, v_profile_id, 'technical_proposal',
    p_title, p_content_markdown, v_version, false
  )
  returning id into v_document_id;

  insert into private.generated_document_save_requests (
    request_id, organization_id, tender_id, generated_document_id,
    created_by, payload_hash
  )
  values (
    p_request_id, v_organization_id, p_tender_id, v_document_id,
    v_profile_id, v_payload_hash
  );

  return jsonb_build_object(
    'id', v_document_id,
    'version', v_version,
    'approved', false,
    'reused', false
  );
end;
$function$;

alter function private.save_generated_proposal_version_internal(uuid, uuid, text, text) owner to postgres;
revoke all on function private.save_generated_proposal_version_internal(uuid, uuid, text, text)
  from public, anon, service_role;
grant execute on function private.save_generated_proposal_version_internal(uuid, uuid, text, text)
  to authenticated;

create or replace function public.save_generated_proposal_version(
  p_request_id uuid,
  p_tender_id uuid,
  p_title text,
  p_content_markdown text
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $function$
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  return private.save_generated_proposal_version_internal(
    p_request_id,
    p_tender_id,
    p_title,
    p_content_markdown
  );
end;
$function$;

alter function public.save_generated_proposal_version(uuid, uuid, text, text) owner to postgres;
revoke all on function public.save_generated_proposal_version(uuid, uuid, text, text)
  from public, anon, service_role;
grant execute on function public.save_generated_proposal_version(uuid, uuid, text, text)
  to authenticated;

drop policy if exists generated_document_save_requests_deny_api
  on private.generated_document_save_requests;
create policy generated_document_save_requests_deny_api
  on private.generated_document_save_requests
  for all to public
  using (false)
  with check (false);

commit;
