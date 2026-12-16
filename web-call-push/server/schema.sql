begin;
create table if not exists public.arev_web_call_subscriptions (
  binding uuid primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  login_id uuid not null references auth.sessions(id) on delete cascade,
  username text not null,
  family_hash text not null,
  topic text not null,
  token text not null unique,
  forget_hash text not null,
  expires_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.arev_web_call_subscriptions enable row level security;
revoke all on public.arev_web_call_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on public.arev_web_call_subscriptions to service_role;
create index if not exists arev_web_calls_target on public.arev_web_call_subscriptions(topic,family_hash,expires_at);
create index if not exists arev_web_calls_login on public.arev_web_call_subscriptions(login_id);
create index if not exists arev_web_calls_owner on public.arev_web_call_subscriptions(owner_id);

create table if not exists public.arev_web_call_events (
  caller text not null,
  target text not null,
  cid text not null,
  state text not null check (state in ('call','missed','cancel','answered','declined')),
  opened_at timestamptz not null default now(),
  primary key (caller,target,cid)
);
alter table public.arev_web_call_events enable row level security;
revoke all on public.arev_web_call_events from public, anon, authenticated;
grant select, insert, update, delete on public.arev_web_call_events to service_role;
create index if not exists arev_web_calls_age on public.arev_web_call_events(opened_at);
create index if not exists arev_web_calls_sender_age on public.arev_web_call_events(caller,opened_at);

create or replace function public.arev_web_call_session(p_owner uuid,p_login uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select from auth.sessions s where s.id=p_login and s.user_id=p_owner
    and (s.not_after is null or s.not_after>now()));
$$;

create or replace function public.arev_web_call_targets(p_topic text,p_family text,p_fhash text)
returns table(binding uuid,owner_id uuid,token text)
language sql stable security definer set search_path = '' as $$
  select w.binding,w.owner_id,w.token from public.arev_web_call_subscriptions w
  join public.profiles p on p.id=w.owner_id and p.username=w.username
  join auth.sessions s on s.id=w.login_id and s.user_id=w.owner_id
  where w.topic=p_topic and w.family_hash=p_fhash and coalesce(p.family_code,'')=p_family
    and p.is_banned is not true and w.expires_at>now()
    and (s.not_after is null or s.not_after>now())
  order by w.updated_at desc limit 8;
$$;

create or replace function public.arev_web_call_transition(p_caller text,p_target text,p_cid text,p_state text)
returns boolean language plpgsql set search_path = '' as $$
declare previous text;
begin
  if p_state not in ('call','missed','cancel','answered','declined') then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('arev-web:'||p_caller,0));
  delete from public.arev_web_call_events where ctid in
    (select ctid from public.arev_web_call_events where opened_at<now()-interval '2 hours' limit 20 for update skip locked);
  if p_state='call' then
    if (select count(*) from public.arev_web_call_events where caller=p_caller and opened_at>now()-interval '1 minute')>=12
      or (select count(*) from public.arev_web_call_events where caller=p_caller and target=p_target and opened_at>now()-interval '1 minute')>=5 then return false; end if;
    insert into public.arev_web_call_events(caller,target,cid,state) values(p_caller,p_target,p_cid,p_state) on conflict do nothing;
    return found;
  end if;
  select state into previous from public.arev_web_call_events where caller=p_caller and target=p_target and cid=p_cid
    and opened_at>now()-interval '2 minutes' for update;
  if previous='call' then
    update public.arev_web_call_events set state=p_state where caller=p_caller and target=p_target and cid=p_cid;
    return true;
  end if;
  return false;
end;
$$;
revoke all on function public.arev_web_call_session(uuid,uuid) from public,anon,authenticated;
revoke all on function public.arev_web_call_targets(text,text,text) from public,anon,authenticated;
revoke all on function public.arev_web_call_transition(text,text,text,text) from public,anon,authenticated;
grant execute on function public.arev_web_call_session(uuid,uuid) to service_role;
grant execute on function public.arev_web_call_targets(text,text,text) to service_role;
grant execute on function public.arev_web_call_transition(text,text,text,text) to service_role;
commit;
