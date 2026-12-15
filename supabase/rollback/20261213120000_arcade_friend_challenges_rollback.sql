-- Rollback for 20261213120000_arcade_friend_challenges (Lab). Restores the
-- board functions, game_finish, notify_score_beaten, delete_my_data and the
-- game_bests read policy as they were (saved live in
-- ~/VINALL-db-backups/2026-12-13-lab-pre-friend-challenges/), then drops the
-- challenge tables and functions. Challenge history is lost; nothing else is.
begin;
do $c$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_arcade_challenge_expiry';
  end if;
end $c$;
CREATE OR REPLACE FUNCTION public._game_rank(p_game text, p_mode text, p_artist text, p_day integer, p_score integer, p_ms integer, p_me uuid, p_friends boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'rank', 1 + count(*) filter (where b.score > p_score or (b.score = p_score and b.elapsed_ms < p_ms)),
    'total', count(*))
  from public.game_bests b
  where b.game = p_game and b.mode = p_mode and b.artist_key = p_artist and b.day = p_day
    and (not p_friends or b.user_id = p_me
         or b.user_id in (select f.following_id from public.follows f where f.follower_id = p_me))
$function$;

CREATE OR REPLACE FUNCTION public.game_board(p_game text, p_mode text, p_artist text DEFAULT '*'::text, p_day integer DEFAULT '-1'::integer, p_friends boolean DEFAULT false, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me   uuid := auth.uid();
  v_rows jsonb;
  v_mine public.game_bests;
  v_rank jsonb;
  v_akey text := coalesce(nullif(p_artist, ''), '*');
  v_day  integer := coalesce(p_day, -1);
  -- NULL means signed out, and a signed-out reader has no friends board: say
  -- so explicitly rather than letting `user_id = NULL` decide it.
  v_fr   boolean := coalesce(p_friends, false) and v_me is not null;
begin
  if coalesce(p_friends, false) and v_me is null then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'me', null);
  end if;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  select coalesce(jsonb_agg(x order by x.rk), '[]'::jsonb) into v_rows from (
    select b.user_id, b.score, b.elapsed_ms, b.artist_label, b.achieved_at,
           p.username, p.avatar_url,
           row_number() over (order by b.score desc, b.elapsed_ms asc, b.achieved_at asc) as rk
    from public.game_bests b
    left join public.profiles p on p.id = b.user_id
    where b.game = p_game and b.mode = p_mode and b.artist_key = v_akey and b.day = v_day
      and (not v_fr or b.user_id = v_me
           or b.user_id in (select f.following_id from public.follows f where f.follower_id = v_me))
    order by b.score desc, b.elapsed_ms asc, b.achieved_at asc
    limit p_limit) x;

  if v_me is not null then
    select * into v_mine from public.game_bests
      where game = p_game and mode = p_mode and artist_key = v_akey and day = v_day and user_id = v_me;
  end if;
  if v_mine.user_id is not null then
    v_rank := public._game_rank(p_game, p_mode, v_akey, v_day, v_mine.score, v_mine.elapsed_ms, v_me, v_fr);
  else
    v_rank := public._game_rank(p_game, p_mode, v_akey, v_day, 2147483647, 0, v_me, v_fr);
    v_rank := jsonb_build_object('rank', null, 'total', (v_rank->>'total')::int);
  end if;

  return jsonb_build_object('rows', v_rows, 'total', v_rank->'total',
    'me', case when v_mine.user_id is null then null else jsonb_build_object(
      'rank', v_rank->'rank', 'score', v_mine.score, 'elapsed_ms', v_mine.elapsed_ms,
      'artist_label', v_mine.artist_label) end);
end $function$;

CREATE OR REPLACE FUNCTION public.game_board_artists(p_game text, p_mode text, p_q text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(jsonb_agg(jsonb_build_object('key', a.artist_key, 'label', a.label, 'players', a.n) order by a.n desc, a.label), '[]'::jsonb)
  from (
    select artist_key, max(artist_label) as label, count(*) as n
    from public.game_bests
    where game = p_game and mode = p_mode and day = -1 and artist_key <> '*'
      and (coalesce(p_q, '') = '' or artist_label ilike '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    group by artist_key
    order by count(*) desc, max(artist_label)
    limit 12) a
$function$;

CREATE OR REPLACE FUNCTION public.game_finish(p_run uuid, p_result jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me    uuid := auth.uid();
  v_run   public.game_runs;
  v_spec  jsonb;
  v_ms    integer;
  v_score integer;
  v_akey  text; v_day integer;
  v_prev  public.game_bests;
  v_best  public.game_bests;
  v_pb    boolean := false;
  v_main  jsonb; v_all jsonb;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  select * into v_run from public.game_runs where id = p_run and user_id = v_me for update;
  if not found then return jsonb_build_object('error', 'unknown_run'); end if;
  if v_run.status <> 'open' then return jsonb_build_object('error', 'already_finished'); end if;
  v_spec := public.game_spec(v_run.game, v_run.mode);
  v_ms := least(extract(epoch from (now() - v_run.started_at)) * 1000, 2000000000)::integer;
  if v_ms > (v_spec->>'max_ms')::integer then
    update public.game_runs set status = 'void', finished_at = now(), elapsed_ms = v_ms where id = p_run;
    return jsonb_build_object('error', 'expired');
  end if;

  begin
    v_score := public.game_score(v_run.game, v_run.mode, p_result, v_ms, v_me, v_run.day);
  exception when others then
    update public.game_runs set status = 'void', finished_at = now(), elapsed_ms = v_ms,
      detail = jsonb_build_object('rejected', sqlerrm, 'result', p_result) where id = p_run;
    return jsonb_build_object('error', 'rejected', 'reason', sqlerrm);
  end;

  update public.game_runs set status = 'done', finished_at = now(), elapsed_ms = v_ms,
    score = v_score, detail = p_result where id = p_run;

  v_akey := coalesce(v_run.artist_key, '*');
  v_day  := coalesce(v_run.day, -1);
  select * into v_prev from public.game_bests
    where game = v_run.game and mode = v_run.mode and artist_key = v_akey and day = v_day and user_id = v_me;
  if v_score > 0 then
    perform public._game_keep_best(v_run, v_akey, v_day, v_score, v_ms);
    if v_akey <> '*' or v_day <> -1 then perform public._game_keep_best(v_run, '*', -1, v_score, v_ms); end if;
    v_pb := v_prev.user_id is null or v_score > v_prev.score or (v_score = v_prev.score and v_ms < v_prev.elapsed_ms);
  end if;

  select * into v_best from public.game_bests
    where game = v_run.game and mode = v_run.mode and artist_key = v_akey and day = v_day and user_id = v_me;
  if v_best.user_id is not null then
    v_main := public._game_rank(v_run.game, v_run.mode, v_akey, v_day, v_best.score, v_best.elapsed_ms, v_me, false);
  end if;
  if v_akey <> '*' or v_day <> -1 then
    select * into v_best from public.game_bests
      where game = v_run.game and mode = v_run.mode and artist_key = '*' and day = -1 and user_id = v_me;
    if v_best.user_id is not null then
      v_all := public._game_rank(v_run.game, v_run.mode, '*', -1, v_best.score, v_best.elapsed_ms, v_me, false);
    end if;
    select * into v_best from public.game_bests
      where game = v_run.game and mode = v_run.mode and artist_key = v_akey and day = v_day and user_id = v_me;
  end if;

  return jsonb_build_object(
    'score', v_score, 'elapsed_ms', v_ms, 'pb', v_pb,
    'best_score', v_best.score, 'best_ms', v_best.elapsed_ms,
    'rank', v_main->'rank', 'total', v_main->'total',
    'overall_rank', v_all->'rank', 'overall_total', v_all->'total',
    'artist_key', v_akey, 'day', v_day, 'game', v_run.game, 'mode', v_run.mode);
end $function$;

CREATE OR REPLACE FUNCTION public.notify_score_beaten()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_old int := case when tg_op = 'UPDATE' then old.score else -1 end;
  v_name text;
  r record;
begin
  if new.score <= v_old or new.score <= 0 then return new; end if;
  begin
    select username into v_name from public.profiles where id = new.user_id;
    for r in
      select b.user_id, b.score
        from public.game_bests b
        join public.follows f on f.follower_id = b.user_id and f.following_id = new.user_id
       where b.game = new.game and b.mode = new.mode and b.artist_key = new.artist_key and b.day = new.day
         and b.user_id <> new.user_id
         and b.score > 0 and b.score >= v_old and b.score < new.score
         and not exists (select 1 from public.blocks k
                          where (k.blocker_id = b.user_id and k.blocked_id = new.user_id)
                             or (k.blocker_id = new.user_id and k.blocked_id = b.user_id))
       order by b.score desc
       limit 20
    loop
      if exists (select 1 from public.notifications n
                  where n.user_id = r.user_id and n.type = 'score_beaten'
                    and n.created_at > now() - interval '20 hours' and n.data ->> 'game' = new.game) then
        continue;
      end if;
      if (select count(*) from public.notifications n
           where n.user_id = r.user_id and n.type = 'score_beaten' and n.created_at > now() - interval '24 hours') >= 3 then
        continue;
      end if;
      insert into public.notifications (user_id, actor_id, type, data)
      values (r.user_id, new.user_id, 'score_beaten', jsonb_build_object(
        'username', coalesce(v_name, 'Someone'), 'game', new.game, 'mode', new.mode,
        'artist_key', new.artist_key, 'artist_label', coalesce(new.artist_label, ''),
        'day', new.day, 'score', new.score, 'yours', r.score));
    end loop;
  exception when others then
    null;  -- a leaderboard write is worth more than its notification
  end;
  return new;
end $function$;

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
    ['suggestions','user_id'], ['liked_songs','user_id'], ['streak_goals','user_id'],
    ['fy_events','user_id'], ['mm_days','user_id'],
    ['social_asks','sender_id'], ['social_asks','recipient_id'],
    ['referral_codes','user_id'], ['referral_misses','user_id'],
    ['referral_redemptions','redeemer_id'],
    ['push_subscriptions','user_id'], ['push_devices','user_id'], ['notify_prefs','user_id']
  ];
  i int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  update public.referral_redemptions set owner_id = null where owner_id = v_me;
  update public.unreleased_albums set created_by = null where created_by = v_me;
  update public.unreleased_album_tracks set created_by = null where created_by = v_me;
  update public.unreleased_singles set created_by = null where created_by = v_me;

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

grant execute on function public.game_board(text, text, text, integer, boolean, integer) to anon, authenticated;
grant execute on function public.game_board_artists(text, text, text) to anon, authenticated;
drop policy if exists game_bests_read on public.game_bests;
create policy game_bests_read on public.game_bests for select using (true);
drop function if exists public.arcade_challenge_create(text, uuid, text, jsonb);
drop function if exists public.arcade_challenge_start(uuid);
drop function if exists public.arcade_challenge_submit(uuid, jsonb);
drop function if exists public.arcade_challenge_decline(uuid);
drop function if exists public.arcade_challenge_list(text);
drop function if exists public._ac_expire(uuid);
drop function if exists public._ac_settle(uuid);
drop function if exists public._ac_view(public.arcade_challenges, uuid);
drop function if exists public._ac_notify(uuid, uuid, text, public.arcade_challenges, jsonb);
drop function if exists public._ac_songrush_score(jsonb, integer, integer);
drop table if exists public.arcade_challenge_decks;
drop table if exists public.arcade_challenges;
drop function if exists public._friend_ids(uuid);
-- refuse_blocked_challenge() is left: production has it, and it is harmless here.
commit;
