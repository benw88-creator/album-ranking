-- Rollback for 20261209180000_arcade_millionaire_imposter.sql (Lab).
-- Restores game_spec, game_score and delete_my_data to their live definitions
-- taken from Lab on 2026-12-09 before the migration, then removes the mm_* objects.
-- game_runs / game_bests rows for 'millionaire' and 'imposter' are left (inert
-- without a game_spec entry); delete them by hand only if wanted.
begin;
create or replace function public.game_spec(p_game text, p_mode text)
returns jsonb language sql immutable as $function$
  select (case
    when p_game in ('cover','coverx','tracklist','year') and p_mode = 'artist'
      then '{"artist":true,"daily":false,"max_ms":3600000}'
    when p_game = 'drop' and p_mode in ('album','song')
      then '{"artist":false,"daily":true,"max_ms":129600000}'
    when p_game = 'earworm' and p_mode = 'daily'
      then '{"artist":false,"daily":true,"max_ms":129600000}'
    when p_game = 'blitz' and p_mode = 'daily'
      then '{"artist":false,"daily":true,"max_ms":3600000}'
    when p_game = 'blitz' and p_mode = 'solo'
      then '{"artist":false,"daily":false,"max_ms":3600000}'
    when p_game = 'recall' and p_mode = 'daily'
      then '{"artist":false,"daily":true,"max_ms":129600000}'
    -- 12.5h: the client resumes a paused run for up to 12 hours (LIVE_TTL).
    when p_game = 'recall' and p_mode = 'endless'
      then '{"artist":false,"daily":false,"max_ms":45000000}'
    when p_game = 'higherlower' and p_mode = 'streams'
      then '{"artist":false,"daily":false,"max_ms":7200000}'
  end)::jsonb
$function$;

CREATE OR REPLACE FUNCTION public.game_score(p_game text, p_mode text, p_r jsonb, p_ms integer, p_user uuid, p_day integer)
 RETURNS integer
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  c int; near int; pool int; g int; s int; n int; k int; letters int;
  par numeric; diff numeric; f numeric; speed numeric;
begin
  p_r := coalesce(p_r, '{}'::jsonb);

  -- Five rounds on one artist's records. Accuracy first (1,000 a round; a
  -- year within one is 700), then speed against a par per game worth at most
  -- 300 a CORRECT round — so a fast wrong run gains nothing and speed tops out
  -- at 23% of the ceiling. Difficulty by game, and the pool factor is what
  -- makes the overall board fair across artists: naming one of five albums
  -- is easier than one of forty, so a small discography is worth less.
  if p_game in ('cover','coverx','tracklist','year') then
    c    := least(greatest(coalesce((p_r->>'correct')::int, 0), 0), 5);
    near := case when p_game = 'year' then least(greatest(coalesce((p_r->>'near')::int, 0), 0), c) else 0 end;
    pool := least(greatest(coalesce((p_r->>'pool')::int, 5), 5), 200);
    if p_ms < 7500 then raise exception 'too fast'; end if;
    par  := case p_game when 'coverx' then 15000 when 'tracklist' then 18000 when 'year' then 10000 else 12000 end;
    diff := case p_game when 'coverx' then 1.35 when 'tracklist' then 1.2 when 'year' then 1.1 else 1.0 end;
    f    := least(1.0, 0.55 + 0.45 * ln(pool) / ln(20));
    speed := greatest(0, least(1, (par * 5 - p_ms) / (par * 5 - 7500)));
    return round(((c - near) * 1000 + near * 700 + 300 * c * speed) * diff * f);
  end if;

  -- Wordle-shaped dailies: guesses decide it, time only separates equals —
  -- the most speed can add (500 / 400) is less than one guess (1,000).
  if p_game = 'drop' then
    g := (p_r->>'guesses')::int;
    if g is null or g < 1 or g > 6 then raise exception 'bad guesses'; end if;
    if not coalesce((p_r->>'solved')::boolean, false) then return 0; end if;
    if p_ms < g * 1500 then raise exception 'too fast'; end if;
    return (7 - g) * 1000 + round(500 * greatest(0, least(1, (600000 - p_ms) / 570000.0)));
  end if;

  -- Earworm also rewards a longer title (more letters to find) and charges
  -- for the hint.
  if p_game = 'earworm' then
    g := (p_r->>'guesses')::int;
    letters := least(greatest(coalesce((p_r->>'letters')::int, 1), 1), 40);
    if g is null or g < 1 or g > 6 then raise exception 'bad guesses'; end if;
    if not coalesce((p_r->>'solved')::boolean, false) then return 0; end if;
    if p_ms < g * 2000 then raise exception 'too fast'; end if;
    return (7 - g) * 1000 + least(letters, 15) * 20
         - case when coalesce((p_r->>'hinted')::boolean, false) then 400 else 0 end
         + round(400 * greatest(0, least(1, (600000 - p_ms) / 570000.0)));
  end if;

  -- Cover Fire already scores speed, streak and RISK in the round; the server
  -- holds it to what ten rounds can make (4,200, the blitz_submit ceiling)
  -- and to what that many right answers can make.
  if p_game = 'blitz' then
    s := coalesce((p_r->>'score')::int, -1);
    c := coalesce((p_r->>'correct')::int, -1);
    if s < 0 or s > 4200 or c < 0 or c > 10 then raise exception 'out of range'; end if;
    if s > c * 600 + 600 then raise exception 'score exceeds answers'; end if;
    if p_ms < 9000 then raise exception 'too fast'; end if;
    return s;
  end if;

  -- Recall's daily is already scored server-side by recall_submit; the board
  -- takes that number and nothing the browser says.
  if p_game = 'recall' and p_mode = 'daily' then
    select r.score into s from public.recall_results r
      where r.user_id = p_user and r.mode = 'daily' and r.day = p_day and r.verified;
    if not found then raise exception 'no daily result'; end if;
    return coalesce(s, 0);
  end if;

  if p_game = 'recall' then   -- endless: at most 1,000 + a 500 streak bonus a song
    s := coalesce((p_r->>'score')::int, -1);
    n := coalesce((p_r->>'played')::int, -1);
    k := coalesce((p_r->>'songs')::int, -1);
    if s < 0 or n < 1 or n > 500 or k < 0 or k > n then raise exception 'out of range'; end if;
    if s > k * 1500 then raise exception 'score exceeds songs'; end if;
    if p_ms < n * 1000 then raise exception 'too fast'; end if;
    return s;
  end if;

  -- Higher or Lower: only the streak is taken; the points are recomputed with
  -- the game's own multiplier (x1, x1.5, x2 ... every three in a row).
  if p_game = 'higherlower' then
    n := coalesce((p_r->>'streak')::int, -1);
    if n < 0 or n > least(2000, (select count(*) from public.ratings where user_id = p_user and kind = 'album')) then raise exception 'out of range'; end if;
    if p_ms < n * 700 then raise exception 'too fast'; end if;
    select coalesce(sum(round(10 * (1 + floor(i / 3.0) * 0.5))), 0)::int into s from generate_series(0, n - 1) i;
    return s;
  end if;

  raise exception 'unknown game';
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
    ['fy_events','user_id']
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

drop function if exists public.mm_status(), public.mm_start(), public.mm_answer(integer), public.mm_next(), public.mm_cashout();
drop function if exists public._mm_view(public.mm_days), public._mm_opts(integer, integer), public._mm_qid(integer, integer), public._mm_ladder(), public._mm_today();
drop table if exists public.mm_days;
drop table if exists public.mm_questions;
commit;
