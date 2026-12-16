-- NOT run by application setup. Run only after production rollout review,
-- provider capability confirmation, and explicit pilot enrollment.
begin;
create extension if not exists pg_cron;
select cron.schedule('arevchat-delayed-v1','* * * * *','select arev_delayed_v1.deliver(20)');
commit;
-- Pause without destroying pending rows:
-- select cron.unschedule('arevchat-delayed-v1');
