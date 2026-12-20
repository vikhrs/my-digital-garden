-- Stable, public display IDs, allocated only by the server. The UUID remains
-- the identity used for authorization and account ownership.
create schema if not exists arev_private;
revoke all on schema arev_private from public, anon, authenticated;
create sequence if not exists arev_private.profile_display_uid
  as bigint start with 2000000 minvalue 2000000 maxvalue 999999999 no cycle;
alter table public.profiles add column if not exists uid text;
-- Preserve the original visible ID reported by the owner for the current
-- @mokka registration; reserve the official account's existing display ID.
update public.profiles
set uid = case username
  when 'edmon' then '0000000'
  when 'mokka' then '1253790'
  else nextval('arev_private.profile_display_uid'::regclass)::text
end
where uid is null;
alter table public.profiles alter column uid set not null;
create unique index if not exists profiles_display_uid_unique on public.profiles(uid);
alter table public.profiles add constraint profiles_display_uid_format check (uid ~ '^[0-9]{7,9}$');
create or replace function arev_private.profile_display_uid_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.uid := old.uid;
  elsif new.username = 'edmon' then
    new.uid := '0000000';
  else
    new.uid := nextval('arev_private.profile_display_uid'::regclass)::text;
  end if;
  return new;
end;
$$;
revoke all on function arev_private.profile_display_uid_guard() from public, anon, authenticated;
create trigger profile_display_uid_guard
before insert or update of uid on public.profiles
for each row execute function arev_private.profile_display_uid_guard();
