-- Staged pilot only. This migration does not enable a worker, grant access to
-- the private table, enroll accounts, or change any existing relay function.
begin;
create schema arev_delayed_v1;
revoke all on schema arev_delayed_v1 from public, anon, authenticated, service_role;
create table arev_delayed_v1.pilot (
  user_id uuid primary key references auth.users(id) on delete cascade
);
create table arev_delayed_v1.pending (
  id uuid primary key,
  sender uuid not null,
  sender_name text not null,
  recipient uuid not null,
  recipient_name text not null,
  login_session uuid not null,
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  state text not null default 'waiting' check(state in ('waiting','cancelled','delivered','failed')),
  sealed text,
  relay_id bigint unique,
  done_at timestamptz,
  check((state='waiting')=(sealed is not null)),
  check((state='delivered')=(relay_id is not null))
);
create index delayed_waiting_due_idx on arev_delayed_v1.pending(due_at,id) where state='waiting';
create index delayed_sender_created_idx on arev_delayed_v1.pending(sender,created_at desc);
alter table arev_delayed_v1.pilot enable row level security;
alter table arev_delayed_v1.pending enable row level security;
revoke all on all tables in schema arev_delayed_v1 from public, anon, authenticated, service_role;

-- Take row locks as well as checking names and UUIDs. The locks serialize
-- publication against removal, renaming, bans, or revocation in these tables.
create function arev_delayed_v1.eligible(p_sender uuid,p_from text,p_recipient uuid,p_to text,p_session uuid)
returns boolean language plpgsql volatile set search_path='' as $$
begin
 if p_sender=p_recipient then return false; end if;
 perform 1 from auth.users u where u.id in (p_sender,p_recipient) order by u.id for share;
 if (select count(*) from auth.users u where u.id in (p_sender,p_recipient) and (u.banned_until is null or u.banned_until<=now()) and u.deleted_at is null)<>2 then return false; end if;
 perform 1 from arev_delayed_v1.pilot b where b.user_id in (p_sender,p_recipient) order by b.user_id for share;
 if (select count(*) from arev_delayed_v1.pilot b where b.user_id in (p_sender,p_recipient))<>2 then return false; end if;
 perform 1 from auth.sessions s where s.id=p_session and s.user_id=p_sender and (s.not_after is null or s.not_after>now()) for share;
 if not found then return false; end if;
 perform 1 from public.profiles p where p.id in (p_sender,p_recipient) order by p.id for share;
 return (select count(*) from public.profiles p
   where ((p.id=p_sender and p.username=p_from) or (p.id=p_recipient and p.username=p_to))
   and p.is_banned is not true and coalesce(p.family_code,'') in ('','arevchat-public-v1'))=2;
end $$;
revoke all on function arev_delayed_v1.eligible(uuid,text,uuid,text,uuid) from public,anon,authenticated,service_role;

create function public.arev_delayed_queue_v1(p_id uuid,p_sender uuid,p_from text,p_recipient uuid,p_to text,p_due timestamptz,p_sealed text)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ses uuid; old arev_delayed_v1.pending%rowtype;
begin
 if u is null or p_sender is distinct from u then raise exception using errcode='42501',message='not authorized'; end if;
 if nullif(auth.jwt()->>'session_id','') is null then raise exception using errcode='42501',message='not authorized'; end if;
 ses:=(auth.jwt()->>'session_id')::uuid;
 if p_id is null or p_recipient is null or p_from is null or p_to is null or p_due is null
 or p_from !~ '^[a-z0-9_]{3,20}$' or p_to !~ '^[a-z0-9_]{3,20}$'
 or p_sealed is null or octet_length(p_sealed)>16000 or p_sealed !~ '^2\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$'
 then raise exception using errcode='22023',message='invalid scheduled message'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,894421));
 select * into old from arev_delayed_v1.pending j where j.id=p_id;
 if found then
  if old.sender<>u or old.recipient<>p_recipient or old.sender_name<>p_from or old.recipient_name<>p_to
    or old.due_at<>p_due or (old.state='waiting' and old.sealed<>p_sealed)
  then raise exception using errcode='42501',message='job unavailable'; end if;
  return old.state;
 end if;
 if p_due<now()+interval '10 seconds' or p_due>now()+interval '7 days'
 then raise exception using errcode='22023',message='scheduled time out of range'; end if;
 if not arev_delayed_v1.eligible(u,p_from,p_recipient,p_to,ses) then
  raise exception using errcode='42501',message='not eligible'; end if;
 if (select count(*) from arev_delayed_v1.pending j where j.sender=u and j.state='waiting')>=25
 or (select count(*) from arev_delayed_v1.pending j where j.sender=u and j.created_at>now()-interval '1 hour')>=25
 then raise exception using errcode='54000',message='schedule limit reached'; end if;
 insert into arev_delayed_v1.pending(id,sender,sender_name,recipient,recipient_name,login_session,due_at,sealed)
 values(p_id,u,p_from,p_recipient,p_to,ses,p_due,p_sealed);
 return 'waiting';
end $$;

create function public.arev_delayed_cancel_v1(p_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); current_state text;
begin
 if u is null then raise exception using errcode='42501',message='not authorized'; end if;
 select j.state into current_state from arev_delayed_v1.pending j where j.id=p_id and j.sender=u for update;
 if not found then return 'missing'; end if;
 if current_state='waiting' then
  update arev_delayed_v1.pending j set state='cancelled',sealed=null,done_at=now() where id=p_id;
  return 'cancelled';
 end if;
 return current_state;
end $$;

create function public.arev_delayed_status_v1(p_id uuid)
returns text language sql stable security definer set search_path='' as $$
 select coalesce((select j.state from arev_delayed_v1.pending j where j.id=p_id and j.sender=auth.uid()),'missing');
$$;
revoke all on function public.arev_delayed_queue_v1(uuid,uuid,text,uuid,text,timestamptz,text),public.arev_delayed_cancel_v1(uuid),public.arev_delayed_status_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.arev_delayed_queue_v1(uuid,uuid,text,uuid,text,timestamptz,text),public.arev_delayed_cancel_v1(uuid),public.arev_delayed_status_v1(uuid) to authenticated;

create function arev_delayed_v1.deliver(p_limit int default 20)
returns int language plpgsql set search_path='' as $$
declare j arev_delayed_v1.pending%rowtype; relay_row bigint; sent int:=0;
begin
 for j in select * from arev_delayed_v1.pending o where o.state='waiting' and o.due_at<=now()
   order by o.due_at,o.id limit least(50,greatest(1,coalesce(p_limit,20))) for update skip locked
 loop
   if j.due_at<now()-interval '1 day' or not arev_delayed_v1.eligible(j.sender,j.sender_name,j.recipient,j.recipient_name,j.login_session) then
      update arev_delayed_v1.pending set state='failed',sealed=null,done_at=now() where id=j.id;
      continue;
   end if;
   -- Relay row and queue state commit together or both roll back. Never
   -- regenerate the ciphertext, change its signed timestamp, or call FCM here.
   insert into public.relay(topic,msg) values('af_d36b471cee54e0072a7d711f145a0d836575a3b0',j.sealed)
   returning id into relay_row;
   update arev_delayed_v1.pending set state='delivered',relay_id=relay_row,sealed=null,done_at=now() where id=j.id;
   sent:=sent+1;
 end loop;
 return sent;
end $$;
revoke all on function arev_delayed_v1.deliver(int) from public,anon,authenticated,service_role;
commit;
