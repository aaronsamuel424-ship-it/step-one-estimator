-- Lets the Monday land report update the Land tab. Run once in Supabase > SQL Editor > New query.
-- The result at the bottom is the report's key. Copy it straight into the cloud environment's network
-- secrets: it is shown only this once. Run this file again to replace the key; the old one stops working.
--
-- The key can do two things: read the lots, and add a report for the app to apply. It cannot change or
-- delete anything, and it cannot see estimates, deals, projects or vendors.
-- To turn it off: delete from public.land_report_key;

create table if not exists public.land_report_key (
  id      int primary key default 1 check (id = 1),
  hash    bytea not null,          -- only a fingerprint is stored, never the key itself
  created timestamptz not null default now()
);
alter table public.land_report_key enable row level security;   -- no policies: nobody can read it through the app
revoke all on public.land_report_key from public, anon, authenticated;

create or replace function public.land_report_check() returns void
language plpgsql security definer set search_path = '' as $$
declare k text := nullif(current_setting('request.headers', true), '')::json ->> 'x-land-report-key';
begin
  if k is null or not exists (select 1 from public.land_report_key where hash = sha256(convert_to(k, 'UTF8'))) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;

-- Every lot, so the report knows what is already there.
create or replace function public.land_report_lots() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public.land_report_check();
  return (select coalesce(jsonb_agg(data order by id), '[]'::jsonb) from public.estimates where id like 'lots:%');
end $$;

-- Adds one report. The app applies it the next time it opens.
create or replace function public.land_report_send(report jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare
  rid text := 'r' || replace(gen_random_uuid()::text, '-', '');
  at  bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  perform public.land_report_check();
  if jsonb_typeof(report) is distinct from 'object' or coalesce(report ->> 'date', '') !~ '^\d{4}-\d\d-\d\d$' then
    raise exception 'The report needs a date like 2027-01-04' using errcode = '22023';
  end if;
  if length(report::text) > 300000 then raise exception 'The report is too large' using errcode = '22023'; end if;
  if (select count(*) from public.estimates where id like 'reports:%' and updated > at - 86400000) >= 10 then
    raise exception 'Too many reports today' using errcode = '54000';
  end if;
  insert into public.estimates (id, data, updated)
    values ('reports:' || rid, report || jsonb_build_object('id', rid, 'applied', 0, 'updated', at), at);
  return rid;
end $$;

revoke all on function public.land_report_check(), public.land_report_lots(), public.land_report_send(jsonb) from public, anon, authenticated;
grant usage on schema public to anon;
grant execute on function public.land_report_lots(), public.land_report_send(jsonb) to anon;

-- Make a new key, keep its fingerprint, and show the key.
with k as materialized (select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '') as v),
saved as (
  insert into public.land_report_key (id, hash) select 1, sha256(convert_to(v, 'UTF8')) from k
  on conflict (id) do update set hash = excluded.hash, created = now()
)
select v as "Copy this key" from k;
