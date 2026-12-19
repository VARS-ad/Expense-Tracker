-- Expense Tracker - run once in Supabase: SQL Editor -> New query -> paste -> Run

create table if not exists public.expenses (
  id            bigint generated always as identity primary key,
  client_id     text unique not null,          -- id made on the phone, stops double-uploads
  worker        text,
  project       text not null,
  amount        numeric(12,2) not null,         -- amount typed by the worker
  category      text not null,                  -- category picked by the worker
  note          text,
  photo_paths   text[] default '{}',
  submitted_at  timestamptz default now(),
  created_at    timestamptz default now(),
  -- filled by the admin screen after the bill photo is read
  ocr_amount    numeric(12,2),
  ocr_vendor    text,
  ocr_date      text,
  ocr_category  text,
  ocr_text      text,
  final_category text,
  final_amount  numeric(12,2),
  status        text default 'new'               -- new | analyzed | approved | rejected
);

alter table public.expenses enable row level security;

-- Workers (anonymous phones) can only ADD expenses - never read or change them
drop policy if exists "anon insert" on public.expenses;
create policy "anon insert" on public.expenses
  for insert to anon with check (true);

-- Only emails listed in public.admins count as admin (so a random sign-up sees nothing)
create table if not exists public.admins (email text primary key);
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where lower(email) = lower(auth.jwt() ->> 'email'))
$$;

-- Admins can read and update everything
drop policy if exists "admin read" on public.expenses;
create policy "admin read" on public.expenses
  for select to authenticated using (public.is_admin());
drop policy if exists "admin update" on public.expenses;
create policy "admin update" on public.expenses
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin delete" on public.expenses;
create policy "admin delete" on public.expenses
  for delete to authenticated using (public.is_admin());

-- Private photo bucket
insert into storage.buckets (id, name, public)
values ('bills', 'bills', false)
on conflict (id) do nothing;

drop policy if exists "anon upload bills" on storage.objects;
create policy "anon upload bills" on storage.objects
  for insert to anon with check (bucket_id = 'bills');

drop policy if exists "admin read bills" on storage.objects;
create policy "admin read bills" on storage.objects
  for select to authenticated using (bucket_id = 'bills' and public.is_admin());

-- Username + password admin: first account created on the admin page becomes admin

create or replace function public.admin_exists() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins)
$$;

create or replace function public.claim_admin() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.admins) and auth.jwt() ->> 'email' is not null then
    insert into public.admins (email) values (lower(auth.jwt() ->> 'email'));
  end if;
  return public.is_admin();
end $$;

revoke all on function public.admin_exists() from public;
revoke all on function public.claim_admin() from public;
grant execute on function public.admin_exists() to anon, authenticated;
grant execute on function public.claim_admin() to authenticated;
