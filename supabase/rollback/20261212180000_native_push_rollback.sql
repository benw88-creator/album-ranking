-- Rollback for 20261212180000_native_push.sql and 20261212190000_badges_og_critic.sql.
-- Drops only what they added. push_fanout() and delete_my_data(): re-apply the
-- previous definitions (20261016110000_fix_push_fanout.sql with the
-- environment's URL, 20261210120000_social_asks.sql). Lab copies of both, and
-- profiles.badges before the Top Critic grandfathering, are in
-- ~/VINALL-db-backups/lab-20261212-native-1.02/before.json.
-- OG numbers assigned by the backfill or og_ensure() are NOT removed: a number,
-- once held, is permanent.
drop trigger if exists notify_score_beaten_trg on public.game_bests;
drop function if exists public.notify_score_beaten();
do $$ begin
  if to_regclass('public.referral_redemptions') is not null then
    execute 'drop trigger if exists notify_reach_paid_trg on public.referral_redemptions';
  end if;
end $$;
drop function if exists public.notify_reach_paid();
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_critic_award';
  end if;
end $$;
drop function if exists public.critic_award_all();
drop function if exists public.critic_check();
drop function if exists public._critic_award(uuid);
drop function if exists public.critic_qualifies(uuid);
drop function if exists public.og_ensure();
drop function if exists public.push_device_register(text, text, text, text);
drop function if exists public.push_device_forget(text);
-- push_fanout reads push_devices: restore it BEFORE dropping the table.
-- drop table if exists public.push_devices;   -- only after push_fanout is restored
-- drop table if exists public.notify_prefs;
