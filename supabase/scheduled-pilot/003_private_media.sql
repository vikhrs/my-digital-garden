-- Pilot only. Create the private arevchat-scheduled-v1 Storage bucket via the
-- Storage API first (6 MiB + 28 bytes, only application/octet-stream).
begin;
create table arev_delayed_v1.media (
 id uuid primary key,
 sender uuid not null,
 sender_name text not null,
 recipient uuid not null,
 recipient_name text not null,
 login_session uuid not null,
 due_at timestamptz not null,
 created_at timestamptz not null default now(),
 attached boolean not null default false
);
create index delayed_media_sender_time_idx on arev_delayed_v1.media(sender,created_at desc);
alter table arev_delayed_v1.media enable row level security;
revoke all on arev_delayed_v1.media from public,anon,authenticated,service_role;

create function public.arev_delayed_reserve_media_v1(p_id uuid,p_sender uuid,p_from text,p_recipient uuid,p_to text,p_due timestamptz)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ses uuid:=nullif(auth.jwt()->>'session_id','')::uuid;
begin
 if u is null or p_sender is distinct from u or ses is null then raise exception using errcode='42501',message='not authorized'; end if;
 if p_id is null or p_from is null or p_to is null or p_recipient is null or p_due is null
  or p_due<now()+interval '20 seconds' or p_due>now()+interval '7 days'
 then raise exception using errcode='22023',message='invalid scheduled media';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,894421));
 if not arev_delayed_v1.eligible(u,p_from,p_recipient,p_to,ses)
 then raise exception using errcode='42501',message='not eligible';end if;
 if (select count(*) from arev_delayed_v1.media m where m.sender=u and m.created_at>now()-interval '1 hour')>=10
 or (select count(*) from arev_delayed_v1.media m where m.sender=u and m.created_at>now()-interval '1 day')>=25
 then raise exception using errcode='54000',message='media reservation limit';end if;
 insert into arev_delayed_v1.media(id,sender,sender_name,recipient,recipient_name,login_session,due_at)
 values(p_id,u,p_from,p_recipient,p_to,ses,p_due);
 return u::text||'/'||p_id::text||'.bin';
end $$;

create function public.arev_delayed_media_allowed_v1(p_path text,p_upload boolean)
returns boolean language sql stable security definer set search_path='' as $$
 select case when p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}[.]bin$' and auth.uid() is not null then
 exists(select 1 from arev_delayed_v1.media m
  join auth.sessions s on s.id::text=auth.jwt()->>'session_id' and s.user_id=auth.uid()
  join auth.users u on u.id=s.user_id and u.deleted_at is null and (u.banned_until is null or u.banned_until<=now())
  join arev_delayed_v1.pilot pilot on pilot.user_id=u.id
  join public.profiles p on p.id=u.id and p.is_banned is not true and coalesce(p.family_code,'') in ('','arevchat-public-v1')
  left join arev_delayed_v1.pending j on j.id=m.id
  where m.sender::text=split_part(p_path,'/',1)
  and m.id::text=split_part(split_part(p_path,'/',2),'.',1)
  and (s.not_after is null or s.not_after>now())
  and ((p_upload and not m.attached and m.created_at>now()-interval '15 minutes' and m.due_at>now()
    and s.id=m.login_session and s.user_id=m.sender and p.username=m.sender_name)
  or (not p_upload and m.attached and j.state='delivered' and
     ((s.user_id=m.sender and p.username=m.sender_name) or (s.user_id=m.recipient and p.username=m.recipient_name)))))
 else false end;
$$;

create function public.arev_delayed_queue_media_v1(p_id uuid,p_sender uuid,p_from text,p_recipient uuid,p_to text,p_due timestamptz,p_sealed text)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); ses uuid:=nullif(auth.jwt()->>'session_id','')::uuid; m arev_delayed_v1.media%rowtype; st text;
begin
 if u is null or p_sender is distinct from u or ses is null then raise exception using errcode='42501',message='not authorized';end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(u::text,894421));
 select * into m from arev_delayed_v1.media where id=p_id and sender=u for update;
 if not found or m.sender_name is distinct from p_from or m.recipient is distinct from p_recipient
 or m.recipient_name is distinct from p_to or m.due_at is distinct from p_due or m.login_session is distinct from ses
 then raise exception using errcode='42501',message='invalid reservation';end if;
 if not m.attached then
  if m.created_at<now()-interval '15 minutes' or not exists(select 1 from storage.objects o
   where o.bucket_id='arevchat-scheduled-v1' and o.name=(u::text||'/'||p_id::text||'.bin') and o.owner_id=u::text
    and coalesce(o.metadata->>'size','0') ~ '^[0-9]{1,8}$'
    and (o.metadata->>'size')::bigint between 29 and 6291484)
  then raise exception using errcode='22023',message='file unavailable';end if;
  -- Prevent taking a different payload over an existing text schedule ID.
  if exists(select 1 from arev_delayed_v1.pending where id=p_id)
  then raise exception using errcode='42501',message='job unavailable';end if;
 end if;
 st:=public.arev_delayed_queue_v1(p_id,p_sender,p_from,p_recipient,p_to,p_due,p_sealed);
 if st='waiting' and not m.attached then update arev_delayed_v1.media set attached=true where id=p_id;end if;
 return st;
end $$;

create or replace function arev_delayed_v1.deliver(p_limit int default 20)
returns int language plpgsql set search_path='' as $$
declare j arev_delayed_v1.pending%rowtype; relay_row bigint; sent int:=0; attached boolean;
begin
 for j in select * from arev_delayed_v1.pending o where o.state='waiting' and o.due_at<=now()
  order by o.due_at,o.id limit least(50,greatest(1,coalesce(p_limit,20))) for update skip locked
 loop
  if j.due_at<now()-interval '1 day' or not arev_delayed_v1.eligible(j.sender,j.sender_name,j.recipient,j.recipient_name,j.login_session) then
   update arev_delayed_v1.pending set state='failed',sealed=null,done_at=now() where id=j.id;
   continue;
  end if;
  attached=exists(select 1 from arev_delayed_v1.media m where m.id=j.id and m.attached);
  if attached and not exists(select 1 from storage.objects o where o.bucket_id='arevchat-scheduled-v1'
    and o.name=(j.sender::text||'/'||j.id::text||'.bin') and o.owner_id=j.sender::text) then
   update arev_delayed_v1.pending set state='failed',sealed=null,done_at=now() where id=j.id;
   continue;
  end if;
  insert into public.relay(topic,msg) values('af_d36b471cee54e0072a7d711f145a0d836575a3b0',
   j.sealed||case when attached then '|asd:'||j.sender::text||'/'||j.id::text||'.bin' else '' end)
   returning id into relay_row;
  update arev_delayed_v1.pending set state='delivered',relay_id=relay_row,sealed=null,done_at=now() where id=j.id;
  sent:=sent+1;
 end loop;
 return sent;
end $$;

revoke all on function public.arev_delayed_reserve_media_v1(uuid,uuid,text,uuid,text,timestamptz),public.arev_delayed_media_allowed_v1(text,boolean),
 public.arev_delayed_queue_media_v1(uuid,uuid,text,uuid,text,timestamptz,text)
 from public,anon,authenticated,service_role;
grant execute on function public.arev_delayed_reserve_media_v1(uuid,uuid,text,uuid,text,timestamptz),public.arev_delayed_media_allowed_v1(text,boolean),
 public.arev_delayed_queue_media_v1(uuid,uuid,text,uuid,text,timestamptz,text) to authenticated;
-- Restrictive policies also narrow any older permissive Storage policies.
create policy arev_scheduled_insert_allow on storage.objects for insert to authenticated
 with check(bucket_id='arevchat-scheduled-v1' and public.arev_delayed_media_allowed_v1(name,true));
create policy arev_scheduled_insert_limit on storage.objects as restrictive for insert to authenticated
 with check(bucket_id<>'arevchat-scheduled-v1' or public.arev_delayed_media_allowed_v1(name,true));
create policy arev_scheduled_read_allow on storage.objects for select to authenticated
 using(bucket_id='arevchat-scheduled-v1' and public.arev_delayed_media_allowed_v1(name,false));
create policy arev_scheduled_read_limit on storage.objects as restrictive for select to authenticated
 using(bucket_id<>'arevchat-scheduled-v1' or public.arev_delayed_media_allowed_v1(name,false));
create policy arev_scheduled_anon_exclude on storage.objects as restrictive for all to anon
 using(bucket_id<>'arevchat-scheduled-v1') with check(bucket_id<>'arevchat-scheduled-v1');
create policy arev_scheduled_no_user_updates on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'arevchat-scheduled-v1') with check(bucket_id<>'arevchat-scheduled-v1');
create policy arev_scheduled_no_user_deletes on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'arevchat-scheduled-v1');
commit;
