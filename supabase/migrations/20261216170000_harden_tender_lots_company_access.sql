-- Close the tender_lots organization-only read boundary.
-- Tender lots inherit the company scope of their parent tender.
-- Keep this API policy SELECT-only; service-role workflows perform writes.
begin;

drop policy if exists tender_lots_org_company_access
  on public.tender_lots;

drop policy if exists tender_lots_company_select
  on public.tender_lots;

create policy tender_lots_company_select
on public.tender_lots
for select
to authenticated
using (
  (select private.is_company_member(company_id))
  and exists (
    select 1
    from public.tenders t
    join public.companies c
      on c.id = t.company_id
     and c.organization_id = t.organization_id
    where t.id = tender_lots.tender_id
      and t.organization_id = tender_lots.organization_id
      and t.company_id = tender_lots.company_id
      and c.is_active is true
  )
);

commit;
