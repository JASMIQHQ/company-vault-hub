-- Replace the matcher Edge Function's multi-request persistence with one
-- service-role-only transaction. Missing/procedural outcomes remain canonical
-- on tender_requirements; compliance_matches only stores evidence-linked rows.
begin;

create or replace function public.replace_tender_evidence_match_results(
  p_tender_id uuid,
  p_results jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_organization_id uuid;
  v_company_id uuid;
  v_company_active boolean;
  v_requirement_count integer;
  v_payload_count integer;
  v_satisfied integer;
  v_needs_review integer;
  v_missing integer;
  v_expired integer;
  v_compliance_percentage numeric;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if p_tender_id is null or p_results is null or jsonb_typeof(p_results) <> 'array' then
    raise exception 'invalid matcher replacement payload' using errcode = '22023';
  end if;

  select t.organization_id, t.company_id, c.is_active
    into v_organization_id, v_company_id, v_company_active
    from public.tenders t
    join public.companies c
      on c.id = t.company_id
     and c.organization_id = t.organization_id
   where t.id = p_tender_id
   for update of t;

  if v_organization_id is null or v_company_id is null or v_company_active is not true then
    raise exception 'tender not found or company inactive' using errcode = '42501';
  end if;

  v_payload_count := jsonb_array_length(p_results);

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
     where jsonb_typeof(item) <> 'object'
        or nullif(item->>'requirement_id', '') is null
        or nullif(item->>'status', '') is null
        or nullif(item->>'confidence', '') is null
  ) then
    raise exception 'each matcher result must include requirement_id, status and confidence' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
     where (item->>'status') not in ('matched', 'manual_review', 'missing', 'expired')
        or (item->>'confidence')::numeric < 0
        or (item->>'confidence')::numeric > 100
        or (nullif(item->>'match_basis', '') is not null
            and (item->>'match_basis') not in (
              'METADATA', 'HYBRID', 'CONTENT', 'CONFLICT',
              'VERIFIED_FACT', 'VERIFIED_FACT+PDF_EVIDENCE',
              'PROCEDURAL_DECLARATION'
            ))
        or ((item->>'status') in ('matched', 'expired')
            and nullif(item->>'matched_document_id', '') is null)
        or ((item->>'status') = 'missing'
            and nullif(item->>'matched_document_id', '') is not null)
        or ((item->>'match_basis') = 'PROCEDURAL_DECLARATION'
            and nullif(item->>'matched_document_id', '') is not null)
  ) then
    raise exception 'matcher result contains an invalid status, confidence, basis or document relationship' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
     group by (item->>'requirement_id')::uuid
    having count(*) > 1
  ) then
    raise exception 'duplicate requirement IDs in matcher result' using errcode = '22023';
  end if;

  select count(*)
    into v_requirement_count
    from public.tender_requirements tr
   where tr.tender_id = p_tender_id
     and tr.organization_id = v_organization_id;

  if v_requirement_count <> v_payload_count then
    raise exception 'matcher result must cover every tender requirement exactly once' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
      left join public.tender_requirements tr
        on tr.id = (item->>'requirement_id')::uuid
       and tr.tender_id = p_tender_id
       and tr.organization_id = v_organization_id
     where tr.id is null
  ) or exists (
    select 1
      from public.tender_requirements tr
     where tr.tender_id = p_tender_id
       and tr.organization_id = v_organization_id
       and not exists (
         select 1
           from jsonb_array_elements(p_results) item
          where (item->>'requirement_id')::uuid = tr.id
       )
  ) then
    raise exception 'matcher result contains a foreign or missing requirement' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
      left join public.company_documents cd
        on cd.id = nullif(item->>'matched_document_id', '')::uuid
     where nullif(item->>'matched_document_id', '') is not null
       and (
         cd.id is null
         or cd.organization_id is distinct from v_organization_id
         or cd.company_id is distinct from v_company_id
         or cd.deleted_at is not null
         or (cd.document_status is not null and cd.document_status::text not in ('active', 'expired'))
       )
  ) then
    raise exception 'candidate evidence must belong to the tender company and be current in the Vault lifecycle' using errcode = '42501';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
      join public.company_documents cd
        on cd.id = (item->>'matched_document_id')::uuid
     where (item->>'status') in ('matched', 'expired')
       and (
         cd.verification_status <> 'verified'
         or cd.verified_doc_type is null
         or not exists (
           select 1
             from public.document_verified_facts dvf
             join public.document_verification_attempts dva
               on dva.id = dvf.verification_attempt_id
              and dva.document_id = dvf.document_id
              and dva.organization_id = dvf.organization_id
              and dva.company_id = dvf.company_id
            where dvf.document_id = cd.id
              and dvf.organization_id = v_organization_id
              and dvf.company_id = v_company_id
              and dvf.confidence = 'high'
              and dvf.verification_attempt_id is not null
              and dvf.doc_type = cd.verified_doc_type
              and dvf.doc_type <> 'OTHER'
              and dva.outcome = 'verified'
         )
       )
  ) then
    raise exception 'matched or expired evidence must have a current high-confidence verified fact' using errcode = '42501';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
      join public.company_documents cd
        on cd.id = (item->>'matched_document_id')::uuid
     where (item->>'status') = 'matched'
       and (
         coalesce(cd.document_status::text, 'active') <> 'active'
         or (cd.expiry_date is not null and cd.expiry_date < current_date)
       )
  ) then
    raise exception 'expired evidence cannot be persisted as matched' using errcode = '22023';
  end if;

  if exists (
    select 1
      from jsonb_array_elements(p_results) item
      join public.company_documents cd
        on cd.id = (item->>'matched_document_id')::uuid
     where (item->>'status') = 'expired'
       and cd.document_status::text <> 'expired'
       and (cd.expiry_date is null or cd.expiry_date >= current_date)
  ) then
    raise exception 'evidence cannot be marked expired without an expired lifecycle state or past expiry date' using errcode = '22023';
  end if;

  delete from public.compliance_matches cm
   where cm.tender_id = p_tender_id
     and cm.organization_id = v_organization_id;

  update public.tender_requirements tr
     set status = (item->>'status')::public.requirement_status,
         matched_document_id = nullif(item->>'matched_document_id', '')::uuid,
         confidence_score = (item->>'confidence')::numeric,
         explanation = nullif(item->>'explanation', ''),
         match_basis = nullif(item->>'match_basis', '')
    from jsonb_array_elements(p_results) item
   where tr.id = (item->>'requirement_id')::uuid
     and tr.tender_id = p_tender_id
     and tr.organization_id = v_organization_id;

  insert into public.compliance_matches (
    organization_id, tender_id, document_id, requirement,
    requirement_type, status, confidence, notes
  )
  select
    v_organization_id,
    p_tender_id,
    nullif(item->>'matched_document_id', '')::uuid,
    coalesce(nullif(concat_ws('. ', nullif(tr.requirement_name, ''), nullif(tr.requirement_text, '')), ''), 'Untitled requirement'),
    tr.category,
    item->>'status',
    (item->>'confidence')::numeric,
    jsonb_build_object(
      'match_basis', nullif(item->>'match_basis', ''),
      'candidate_document_id', nullif(item->>'matched_document_id', ''),
      'verification_required', (item->>'status') = 'manual_review'
        and nullif(item->>'matched_document_id', '') is not null
    )::text
  from jsonb_array_elements(p_results) item
  join public.tender_requirements tr
    on tr.id = (item->>'requirement_id')::uuid
   and tr.tender_id = p_tender_id
   and tr.organization_id = v_organization_id
  where nullif(item->>'matched_document_id', '') is not null;

  select
    count(*) filter (where (item->>'status') = 'matched'),
    count(*) filter (where (item->>'status') = 'manual_review'),
    count(*) filter (where (item->>'status') = 'missing'),
    count(*) filter (where (item->>'status') = 'expired')
    into v_satisfied, v_needs_review, v_missing, v_expired
    from jsonb_array_elements(p_results) item;

  v_compliance_percentage := case
    when v_payload_count = 0 then 0
    else round((v_satisfied::numeric / v_payload_count::numeric) * 100, 0)
  end;

  update public.tenders
     set compliance_percentage = v_compliance_percentage,
         matching_status = case when v_needs_review > 0 then 'MATCHING_REVIEW' else 'MATCHED' end
   where id = p_tender_id
     and organization_id = v_organization_id
     and company_id = v_company_id;

  return jsonb_build_object(
    'total', v_payload_count,
    'satisfied', v_satisfied,
    'needs_review', v_needs_review,
    'missing', v_missing,
    'expired', v_expired,
    'compliance_percentage', v_compliance_percentage
  );
end;
$function$;

alter function public.replace_tender_evidence_match_results(uuid, jsonb) owner to postgres;
revoke all on function public.replace_tender_evidence_match_results(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.replace_tender_evidence_match_results(uuid, jsonb)
  to service_role;

commit;
