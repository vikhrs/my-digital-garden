-- Supabase -> SQL Editor -> New query -> Run (один раз)

-- 1. Только для первоначальной настройки. Не применять к проекту ArevChat с push-регистрацией.
do $legacy_setup_guard$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'profiles' and column_name = 'family_code'
  ) then
    raise exception 'Legacy setup is not safe for this project: profiles.family_code is used for device registration';
  end if;
end;
$legacy_setup_guard$;
alter table public.profiles
  add column if not exists nickname text,
  add column if not exists username text,
  add column if not exists is_verified boolean not null default false,
  add column if not exists is_banned boolean not null default false;

-- 2. Закрыть доступ: публичный ключ (anon) ничего не видит
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant usage on schema public to anon, authenticated;
grant select, insert, delete on public.profiles to authenticated;
grant update (nickname) on public.profiles to authenticated;

drop policy if exists "profiles read" on public.profiles;
drop policy if exists "profiles insert own" on public.profiles;
drop policy if exists "profiles update own" on public.profiles;
drop policy if exists "profiles delete own" on public.profiles;
drop policy if exists "profiles select own" on public.profiles;

create policy "profiles select own" on public.profiles
  for select to authenticated using (id = auth.uid());
create policy "profiles insert own" on public.profiles
  for insert to authenticated
  with check (id = auth.uid() and is_verified = false and is_banned = false);
create policy "profiles update own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());
create policy "profiles delete own" on public.profiles
  for delete to authenticated using (id = auth.uid());

-- 3. Проверка занятости юзернейма (возвращает только true/false)
create or replace function public.username_available(p_username text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (select 1 from public.profiles where username = lower(p_username));
$$;
revoke all on function public.username_available(text) from public;
grant execute on function public.username_available(text) to anon, authenticated;

-- 4. Удаление своего аккаунта
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;
  delete from public.profiles where id = auth.uid();
  delete from auth.users where id = auth.uid();
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

notify pgrst, 'reload schema';
