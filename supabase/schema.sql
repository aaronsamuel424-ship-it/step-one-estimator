-- Step One Estimator: run once in Supabase > SQL Editor > New query.
-- Everyone you add as a user (Authentication > Users) shares the same estimates.

create table if not exists public.estimates (
  id         text primary key,
  data       jsonb not null,
  updated    bigint not null default 0,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

create table if not exists public.app_settings (
  id   text primary key,
  data jsonb not null
);

alter table public.estimates    enable row level security;
alter table public.app_settings enable row level security;

-- Only signed-in users can read or change anything.
drop policy if exists "team can read estimates"   on public.estimates;
drop policy if exists "team can add estimates"    on public.estimates;
drop policy if exists "team can change estimates" on public.estimates;
drop policy if exists "team can delete estimates" on public.estimates;
create policy "team can read estimates"   on public.estimates for select to authenticated using (true);
create policy "team can add estimates"    on public.estimates for insert to authenticated with check (true);
create policy "team can change estimates" on public.estimates for update to authenticated using (true) with check (true);
create policy "team can delete estimates" on public.estimates for delete to authenticated using (true);

drop policy if exists "team can read settings"   on public.app_settings;
drop policy if exists "team can write settings"  on public.app_settings;
drop policy if exists "team can change settings" on public.app_settings;
create policy "team can read settings"   on public.app_settings for select to authenticated using (true);
create policy "team can write settings"  on public.app_settings for insert to authenticated with check (true);
create policy "team can change settings" on public.app_settings for update to authenticated using (true) with check (true);

-- Keep updated_by and updated_at current on every save.
create or replace function public.touch_estimate() returns trigger language plpgsql as $$
begin
  new.updated_by := auth.uid();
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists touch_estimate on public.estimates;
create trigger touch_estimate before insert or update on public.estimates
  for each row execute function public.touch_estimate();

-- Newer Supabase projects don't expose new tables to the app automatically.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.estimates    to authenticated;
grant select, insert, update        on public.app_settings to authenticated;
