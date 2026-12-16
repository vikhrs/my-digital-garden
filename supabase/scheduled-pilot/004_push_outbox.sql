-- Delivery and notification are separated. A push can never send a message,
-- and a Firebase failure cannot retry or roll back a delivered message.
begin;
create table arev_delayed_v1.push_outbox (
 id uuid primary key references arev_delayed_v1.pending(id) on delete cascade,
 expires timestamptz not null default now()+interval '10 minutes',
 next_at timestamptz not null default now(),
 lease uuid,
 tries int not null default 0,
 done boolean not null default false
);
create index delayed_push_due_idx on arev_delayed_v1.push_outbox(next_at,id) where not done;
alter table arev_delayed_v1.push_outbox enable row level security;
revoke all on arev_delayed_v1.push_outbox from public,anon,authenticated,service_role;

create function arev_delayed_v1.mark_push()
returns trigger language plpgsql set search_path='' as $$
begin
 insert into arev_delayed_v1.push_outbox(id) values(new.id) on conflict do nothing;
 return new;
end $$;
revoke all on function arev_delayed_v1.mark_push() from public,anon,authenticated,service_role;
create trigger arev_delayed_push_on_delivery after update of state on arev_delayed_v1.pending
 for each row when (old.state='waiting' and new.state='delivered') execute function arev_delayed_v1.mark_push();

-- pgcrypto is not required: PostgreSQL's built-in sha256 mirrors legacy push.
-- These results are only visible to the isolated Edge worker's service role.
create function public.arev_delayed_claim_push_v1()
returns table(job_id uuid,lease_id uuid,sender_name text,topic text,tokens text[])
language plpgsql security definer set search_path='' as $$
declare q arev_delayed_v1.push_outbox%rowtype; j arev_delayed_v1.pending%rowtype;
 fam text; generation timestamptz; t text; v text[];
begin
 for q in select * from arev_delayed_v1.push_outbox x
   where not x.done and x.next_at<=now() order by x.next_at,x.id limit 10 for update skip locked
 loop
  select * into j from arev_delayed_v1.pending p where p.id=q.id;
  if q.expires<=now() or q.tries>=4 or not found or j.state<>'delivered'
   or not arev_delayed_v1.eligible(j.sender,j.sender_name,j.recipient,j.recipient_name,j.login_session) then
    update arev_delayed_v1.push_outbox set done=true,lease=null where id=q.id;
    continue;
  end if;
  select coalesce(p.family_code,''),p.created_at into fam,generation
   from public.profiles p where p.id=j.recipient and p.username=j.recipient_name;
  t:='pfn_'||left(encode(sha256(convert_to('arevchat-notify:'||fam||':'||j.recipient_name,'UTF8')),'hex'),32);
  select array(select distinct f.token from public.fcm_tokens_next f join public.sessions s
   on s.id=f.session_id and s.device_id=f.device_id and s.user_id=j.recipient_name
   where f.usr=t and f.family_hash=encode(sha256(convert_to(fam,'UTF8')),'hex')
    and f.expires_at>now() and s.expires_at>now() and s.revoked is false
    and generation is not null and s.created_at>=generation and length(f.token) between 40 and 4096 limit 6) into v;
  if cardinality(v)=0 then
    update arev_delayed_v1.push_outbox set done=true,lease=null where id=q.id;
    continue;
  end if;
  update arev_delayed_v1.push_outbox set lease=pg_catalog.gen_random_uuid(),next_at=now()+interval '90 seconds',tries=q.tries+1
   where id=q.id returning lease into lease_id;
  job_id=q.id;sender_name=j.sender_name;topic=t;tokens=v;return next;
 end loop;
end $$;

create function public.arev_delayed_finish_push_v1(p_id uuid,p_lease uuid,p_finished boolean)
returns boolean language sql security definer set search_path='' as $$
 with updated as (update arev_delayed_v1.push_outbox
  set done=p_finished,lease=null where id=p_id and lease=p_lease and not done returning id)
 select exists(select 1 from updated);
$$;
revoke all on function public.arev_delayed_claim_push_v1(),public.arev_delayed_finish_push_v1(uuid,uuid,boolean)
 from public,anon,authenticated,service_role;
grant execute on function public.arev_delayed_claim_push_v1(),public.arev_delayed_finish_push_v1(uuid,uuid,boolean) to service_role;
commit;
