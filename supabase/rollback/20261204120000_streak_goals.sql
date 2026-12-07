-- Rollback for 20261204120000_streak_goals.
-- delete_my_data() is restored verbatim from production cqfxyebejpkyhswolrwi, read 2026-12-07
-- before the migration was applied (backup ~/VINALL-db-backups/2026-12-07-pre-1.0.1/public-functions.json).
-- Dropping the table removes only goals set after the migration; Discs already paid stay paid.
begin;
CREATE OR REPLACE FUNCTION public.delete_my_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
    ['suggestions','user_id'], ['liked_songs','user_id']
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
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
drop function if exists public.streak_goal_claim();
drop function if exists public.streak_goal_set(int);
drop function if exists public.streak_goal_state();
drop function if exists public.streak_goal_reward(int);
drop table if exists public.streak_goals;
delete from supabase_migrations.schema_migrations where version = '20261204120000';
commit;
