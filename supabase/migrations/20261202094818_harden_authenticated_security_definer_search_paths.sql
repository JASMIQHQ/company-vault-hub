-- Harden authenticated SECURITY DEFINER helpers against temporary-schema object shadowing.
-- Every referenced table and helper is schema-qualified; the function search_path is empty.
create or replace function public.active_tender_count()
returns integer
language sql
stable
security definer
set search_path to ''
as $function$
  select count(*)
  from public.tenders t
  where t.organization_id = public.current_organization_id()
    and t.status = 'active';
$function$;

create or replace function public.calculate_company_completion(p_org uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  score integer := 0;
begin
  if not public.is_org_member(p_org) then
    raise exception 'forbidden';
  end if;

  if exists (select 1 from public.company_documents where organization_id = p_org and category = 'Company Registration') then
    score := score + 20;
  end if;
  if exists (select 1 from public.company_documents where organization_id = p_org and category = 'Tax') then
    score := score + 20;
  end if;
  if exists (select 1 from public.company_documents where organization_id = p_org and category = 'Financial') then
    score := score + 20;
  end if;
  if exists (select 1 from public.company_documents where organization_id = p_org and category = 'Compliance') then
    score := score + 20;
  end if;
  if exists (select 1 from public.company_documents where organization_id = p_org and category = 'Personnel') then
    score := score + 20;
  end if;

  return score;
end;
$function$;

create or replace function public.check_duplicate_document(p_org uuid, p_hash text)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.is_org_member(p_org) then
    raise exception 'forbidden';
  end if;

  return exists (
    select 1
    from public.company_documents cd
    where cd.organization_id = p_org
      and cd.sha256_hash = p_hash
      and cd.document_status = 'active'
      and cd.version = (
        select max(c2.version)
        from public.company_documents c2
        where c2.organization_id = cd.organization_id
          and c2.sha256_hash = cd.sha256_hash
      )
  );
end;
$function$;

create or replace function public.current_role_id()
returns uuid
language sql
stable
security definer
set search_path to ''
as $function$
  select om.role_id
  from public.organization_members om
  where om.profile_id = public.current_profile_id()
  limit 1;
$function$;

create or replace function public.document_exists(p_sha256_hash text)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select exists (
    select 1
    from public.company_documents cd
    where cd.organization_id = public.current_organization_id()
      and cd.sha256_hash = p_sha256_hash
      and cd.document_status = 'active'
  );
$function$;

create or replace function public.expiring_document_count(days_ahead integer default 30)
returns integer
language sql
stable
security definer
set search_path to ''
as $function$
  select count(*)
  from public.company_documents cd
  where cd.organization_id = public.current_organization_id()
    and cd.expiry_date is not null
    and cd.expiry_date <= current_date + days_ahead
    and cd.document_status = 'active';
$function$;

create or replace function public.get_dashboard_summary(p_org uuid)
returns table (
  documents bigint,
  active_tenders bigint,
  expiring_documents bigint,
  generated_documents bigint
)
language plpgsql
security definer
set search_path to ''
as $function$
begin
  if not public.is_org_member(p_org) then
    raise exception 'forbidden';
  end if;

  return query
  select
    (select count(*) from public.company_documents where organization_id = p_org and document_status = 'active'),
    (select count(*) from public.tenders where organization_id = p_org and status = 'active'),
    (select count(*) from public.company_documents where organization_id = p_org and expiry_date <= current_date + interval '90 days' and document_status = 'active'),
    (select count(*) from public.generated_documents where organization_id = p_org);
end;
$function$;

create or replace function public.get_organization_dashboard_stats(p_organization_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  result jsonb;
begin
  if not public.is_org_member(p_organization_id) then
    raise exception 'forbidden';
  end if;

  select jsonb_build_object(
    'documents', (select count(*) from public.company_documents where organization_id = p_organization_id),
    'active_documents', (select count(*) from public.company_documents where organization_id = p_organization_id and document_status = 'active'),
    'expiring_documents', (select count(*) from public.company_documents where organization_id = p_organization_id and expiry_date is not null and expiry_date <= current_date + 30),
    'tenders', (select count(*) from public.tenders where organization_id = p_organization_id),
    'analyzed_tenders', (select count(*) from public.tenders where organization_id = p_organization_id and analysis_status = 'analyzed'),
    'requirements', (select count(*) from public.tender_requirements where organization_id = p_organization_id),
    'matches', (select count(*) from public.compliance_matches where organization_id = p_organization_id),
    'generated_documents', (select count(*) from public.generated_documents where organization_id = p_organization_id)
  )
  into result;

  return result;
end;
$function$;

create or replace function public.organization_document_count()
returns integer
language sql
stable
security definer
set search_path to ''
as $function$
  select count(*)
  from public.company_documents cd
  where cd.organization_id = public.current_organization_id()
    and cd.document_status = 'active';
$function$;

create or replace function public.verified_document_count()
returns integer
language sql
stable
security definer
set search_path to ''
as $function$
  select count(*)
  from public.company_documents cd
  where cd.organization_id = public.current_organization_id()
    and cd.analysis_status = 'verified';
$function$;
