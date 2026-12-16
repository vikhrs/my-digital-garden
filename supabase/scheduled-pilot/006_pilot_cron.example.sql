-- Optional after private bucket, isolated Edge worker, pg_net and exact
-- test enrollments are configured. It is not an application migration.
-- Put a pilot expiry here and keep the regular ArevChat services untouched.
select cron.schedule('arevchat-delayed-full-qa','* * * * *',$job$
do $tick$
declare one_time uuid;
begin
 if now() >= timestamptz '__TEST_END_UTC__' then
   perform cron.unschedule('arevchat-delayed-full-qa');return;
 end if;
 perform arev_delayed_v1.deliver(20);
 if not exists(select 1 from arev_delayed_v1.push_outbox where not done and next_at<=now()) then return;end if;
 delete from arev_delayed_v1.push_wake where expires_at<=now();
 insert into arev_delayed_v1.push_wake default values returning nonce into one_time;
 -- pg_net starts the request after the transaction commits.
 perform net.http_post(
  url:='https://sokswjqgtrovluexsokq.supabase.co/functions/v1/arev-delayed-push',
  headers:=jsonb_build_object('Content-Type','application/json','x-arev-scheduler-nonce',one_time::text),
  body:='{}'::jsonb,timeout_milliseconds:=80000
 );
end $tick$;
$job$);
-- Pause: select cron.unschedule('arevchat-delayed-full-qa');
