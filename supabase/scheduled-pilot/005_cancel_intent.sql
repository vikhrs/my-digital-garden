-- An explicit cancel can arrive before an enqueue whose response was lost.
-- Keep a short-lived tombstone so either committed order produces cancellation.
begin;
create table arev_delayed_v1.cancel_intent (
 sender uuid not null,
 id uuid not null,
 created timestamptz not null default now(),
 primary key(sender,id)
);
create index delayed_cancel_age_idx on arev_delayed_v1.cancel_intent(sender,created desc);
alter table arev_delayed_v1.cancel_intent enable row level security;
revoke all on arev_delayed_v1.cancel_intent from public,anon,authenticated,service_role;

create function arev_delayed_v1.active_actor(p_uid uuid,p_session uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users u on u.id=s.user_id
  join arev_delayed_v1.pilot pilot on pilot.user_id=u.id where s.id=p_session and s.user_id=p_uid
  and (s.not_after is null or s.not_after>now()) and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now()));
$$;
revoke all on function arev_delayed_v1.active_actor(uuid,uuid) from public,anon,authenticated,service_role;
create or replace function public.arev_delayed_queue_v1(p_id uuid,p_sender uuid,p_from text,p_recipient uuid,p_to text,p_due timestamptz,p_sealed text)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ses uuid; old arev_delayed_v1.pending%rowtype;
begin
 if u is null or p_sender is distinct from u then raise exception using errcode='42501',message='not authorized'; end if;
 if nullif(auth.jwt()->>'session_id','') is null then raise exception using errcode='42501',message='not authorized'; end if;
 ses:=(auth.jwt()->>'session_id')::uuid;
 if not arev_delayed_v1.active_actor(u,ses) then raise exception using errcode='42501',message='not authorized';end if;
 if p_id is null or p_recipient is null or p_from is null or p_to is null or p_due is null
 or p_from !~ '^[a-z0-9_]{3,20}$' or p_to !~ '^[a-z0-9_]{3,20}$'
 or p_sealed is null or octet_length(p_sealed)>16000 or p_sealed !~ '^2\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{24,}$'
 then raise exception using errcode='22023',message='invalid scheduled message'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,894421));
 if exists(select 1 from arev_delayed_v1.cancel_intent t where t.sender=u and t.id=p_id) then return 'cancelled';end if;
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

create or replace function public.arev_delayed_cancel_v1(p_id uuid)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ses uuid:=nullif(auth.jwt()->>'session_id','')::uuid; current_state text;
begin
 if p_id is null or not arev_delayed_v1.active_actor(u,ses) then raise exception using errcode='42501',message='not authorized';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,894421));
 select j.state into current_state from arev_delayed_v1.pending j where j.id=p_id and j.sender=u for update;
 if found then
  if current_state='waiting' then
   update arev_delayed_v1.pending set state='cancelled',sealed=null,done_at=now() where id=p_id;
   return 'cancelled';
  end if;
  return current_state;
 end if;
 if exists(select 1 from arev_delayed_v1.cancel_intent where sender=u and id=p_id) then return 'cancelled';end if;
 if (select count(*) from arev_delayed_v1.cancel_intent where sender=u and created>now()-interval '1 hour')>=75
 then raise exception using errcode='54000',message='cancel limit reached';end if;
 insert into arev_delayed_v1.cancel_intent(sender,id) values(u,p_id);
 return 'cancelled';
end $$;

create or replace function public.arev_delayed_status_v1(p_id uuid)
returns text language sql stable security definer set search_path='' as $$
 select case when arev_delayed_v1.active_actor(auth.uid(),nullif(auth.jwt()->>'session_id','')::uuid)
  then coalesce((select j.state from arev_delayed_v1.pending j where j.id=p_id and j.sender=auth.uid()),
   (select 'cancelled' from arev_delayed_v1.cancel_intent t where t.sender=auth.uid() and t.id=p_id),'missing') else 'missing' end;
$$;
commit;
