begin;
create table arev_delayed_v1.push_wake (
 nonce uuid primary key default pg_catalog.gen_random_uuid(),
 expires_at timestamptz not null default now()+interval '30 seconds'
);
alter table arev_delayed_v1.push_wake enable row level security;
revoke all on arev_delayed_v1.push_wake from public,anon,authenticated,service_role;

create function public.arev_delayed_claim_push_once_v1(p_nonce uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
begin
 delete from arev_delayed_v1.push_wake where nonce=p_nonce and expires_at>now();
 if not found then return null;end if;
 return coalesce((select jsonb_agg(to_jsonb(row_event)) from public.arev_delayed_claim_push_v1() row_event),'[]'::jsonb);
end $$;
revoke all on function public.arev_delayed_claim_push_once_v1(uuid) from public,anon,authenticated,service_role;
grant execute on function public.arev_delayed_claim_push_once_v1(uuid) to service_role;
-- Callers of the worker must consume a one-time wake. Only its SQL wrapper
-- runs the base claim; a stale provider response still requires the job lease.
revoke execute on function public.arev_delayed_claim_push_v1() from service_role;
commit;
