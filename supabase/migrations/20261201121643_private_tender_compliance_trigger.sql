-- Keep direct compliance refreshes company-member guarded while allowing
-- the SECURITY DEFINER requirement trigger to maintain the aggregate.
-- The trigger owner (postgres) is the only caller of the private helper.
begin;

create or replace function private.refresh_tender_compliance_aggregate(p_tender_id uuid)
returns numeric
language plpgsql
security invoker
set search_path = ''
as $function$
declare
  v_total_requirements numeric;
  v_matched_requirements numeric;
  v_compliance numeric;
  v_tender_id uuid;
begin
  select t.id
    into v_tender_id
    from public.tenders t
   where t.id = p_tender_id
   for update;

  if v_tender_id is null then
    raise exception 'tender not found' using errcode = 'P0002';
  end if;

  select count(*)::numeric
    into v_total_requirements
    from public.tender_requirements tr
   where tr.tender_id = v_tender_id;

  if v_total_requirements = 0 then
    v_compliance := 0;
  else
    select count(*)::numeric
      into v_matched_requirements
      from public.tender_requirements tr
     where tr.tender_id = v_tender_id
       and tr.status = 'matched';

    v_compliance := round((v_matched_requirements / v_total_requirements) * 100, 2);
  end if;

  update public.tenders
     set compliance_percentage = v_compliance
   where id = v_tender_id;

  return v_compliance;
end;
$function$;

alter function private.refresh_tender_compliance_aggregate(uuid) owner to postgres;
revoke all on function private.refresh_tender_compliance_aggregate(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.refresh_tender_compliance_aggregate(uuid) to postgres;

create or replace function public.refresh_compliance()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    perform private.refresh_tender_compliance_aggregate(old.tender_id);
    return old;
  end if;

  if tg_op = 'UPDATE' and old.tender_id is distinct from new.tender_id then
    perform private.refresh_tender_compliance_aggregate(old.tender_id);
  end if;

  perform private.refresh_tender_compliance_aggregate(new.tender_id);
  return new;
end;
$function$;

alter function public.refresh_compliance() owner to postgres;
revoke all on function public.refresh_compliance() from public, anon, authenticated;
grant execute on function public.refresh_compliance() to postgres, service_role;

commit;
