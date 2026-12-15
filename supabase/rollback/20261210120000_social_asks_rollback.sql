-- Rollback for 20261210120000_social_asks.sql (Lab). Drops the asks and their
-- functions and restores delete_my_data() without social_asks. Notifications
-- already delivered (types suggestion / rate_ask / rate_done) are left alone:
-- old clients print them, nothing else reads them.
begin;
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_retention_social_asks';
  end if;
end $$;
drop function if exists public.social_sent();
drop function if exists public.social_decline(uuid);
drop function if exists public.social_answer(uuid, integer);
drop function if exists public.social_send(text, uuid[], jsonb, text);
drop function if exists public.social_friends();
drop function if exists public.social_are_friends(uuid, uuid);
drop table if exists public.social_asks;
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare
  v_me uuid := auth.uid();
  t    text;
  c    text;
  pairs text[][] := array[
    ['lore_answers','user_id'], ['ratings','user_id'], ['crate_feed','user_id'],
    ['feed_likes','user_id'], ['feed_comments','user_id'], ['follows','follower_id'],
    ['follows','following_id'], ['groove_members','user_id'], ['grooves','owner_id'],
    ['lists','user_id'], ['leaderboard_times','user_id'], ['analytics_events','user_id'],
    ['reports','reporter_id'], ['blocks','blocker_id'], ['blocks','blocked_id'],
    ['notifications','user_id'], ['notifications','actor_id'],
    ['app_state','user_id'], ['listening_plays','user_id'], ['collection','user_id'],
    ['milestone_claims','user_id'], ['recall_results','user_id'],
    ['suggestions','user_id'], ['liked_songs','user_id'], ['streak_goals','user_id'],
    ['fy_events','user_id'], ['mm_days','user_id']
  ];
  i int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  for i in 1 .. array_length(pairs, 1) loop
    t := pairs[i][1];
    c := pairs[i][2];
    if to_regclass('public.' || t) is not null
       and exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = t and column_name = c) then
      execute format('delete from public.%I where %I = $1', t, c) using v_me;
    end if;
  end loop;
  delete from public.profiles where id = v_me;
end;
$function$;
commit;
