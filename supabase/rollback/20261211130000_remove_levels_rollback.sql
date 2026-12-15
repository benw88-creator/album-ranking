-- Rollback for 20261211130000_remove_levels.sql (Lab): the 16 function definitions
-- captured from the Lab database on 2026-12-11 before the migration, plus the trigger.
-- Levels are recomputed on each profile's next write. Run AFTER the referral v2 rollback if both.
begin;
drop function if exists public.collection_leaderboard(integer);
CREATE OR REPLACE FUNCTION public.collection_leaderboard(p_limit integer DEFAULT 25)
 RETURNS TABLE(user_id uuid, username text, avatar_url text, net_worth bigint, owned bigint, level integer)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select c.user_id, coalesce(pr.username, 'someone'), coalesce(pr.avatar_url, ''),
         sum(c.price)::bigint, count(*)::bigint, coalesce(pr.level, 1)
  from public.collection c
  join public.profiles pr on pr.id = c.user_id
  group by c.user_id, pr.username, pr.avatar_url, pr.level
  order by sum(c.price) desc
  limit greatest(1, least(coalesce(p_limit, 25), 100));
$function$
;

CREATE OR REPLACE FUNCTION public.collection_press(p_album text, p_finish text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_row   public.collection;
  v_cost  integer;
  v_needs text;
  v_cert  jsonb;
  v_tier  text;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select cost, needs into v_cost, v_needs from public.finish_spec(p_finish);
  if v_cost is null then raise exception 'No such finish'; end if;

  select * into v_row from public.collection where user_id = v_me and album_id = p_album for update;
  if v_row.user_id is null then raise exception 'You do not own that record'; end if;

  if p_finish = any(coalesce(v_row.owned_finishes, '{}'::text[])) then
    raise exception 'That finish is already on this record';
  end if;

  v_cert := public.collection_marks(v_me, p_album);
  v_tier := v_cert ->> 'tier';
  if public.cert_rank(v_tier) < public.cert_rank(v_needs) then
    raise exception 'That finish needs %, and this record is %', v_needs, coalesce(v_tier, 'uncertified');
  end if;

  select * into p from public.profiles where id = v_me for update;
  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'That costs % Discs', v_cost;
  end if;

  update public.profiles set
    discs = case when coalesce(is_admin, false) then discs else coalesce(discs, 0) - v_cost end
  where id = v_me
  returning * into p;

  update public.collection set
    owned_finishes = array_append(coalesce(owned_finishes, '{}'::text[]), p_finish),
    finish         = p_finish
  where user_id = v_me and album_id = p_album
  returning * into v_row;

  return jsonb_build_object('ok', true, 'finish', v_row.finish,
                            'owned_finishes', v_row.owned_finishes,
                            'spent', v_cost, 'discs', p.discs,
                            'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $function$
;

CREATE OR REPLACE FUNCTION public.hold_level_floor()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- A client can never write its own floor (or anything else here).
  if current_user = 'authenticated' then
    new.level_floor := case when tg_op = 'UPDATE' then old.level_floor else 1 end;
  end if;
  new.level := greatest(coalesce(new.level, 1), coalesce(new.level_floor, 1));
  return new;
end $function$
;

CREATE OR REPLACE FUNCTION public.level_for_xp(p_xp bigint)
 RETURNS integer
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare v_level integer := 1; v_acc bigint := 0;
begin
  loop
    exit when v_level >= 200;
    v_acc := v_acc + public.xp_step(v_level);
    exit when coalesce(p_xp, 0) < v_acc;
    v_level := v_level + 1;
  end loop;
  return v_level;
end $function$
;

CREATE OR REPLACE FUNCTION public.pin_profile_economy()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
    if tg_op = 'UPDATE' then
      -- Unchanged: lifetime_xp is still every Disc ever earned, and the
      -- Statistics tile prints it under exactly that name.
      if coalesce(new.discs, 0) > coalesce(old.discs, 0) then
        new.lifetime_xp := coalesce(old.lifetime_xp, 0) + (coalesce(new.discs, 0) - coalesce(old.discs, 0));
      end if;

      -- A game paid out. wallet_award_game merges a per-game count into
      -- game_awards for the day, so the day's total rising by one is a game
      -- completed — and it is already capped, which is what bounds this.
      if public.xp_awards_total(new.game_awards) > public.xp_awards_total(old.game_awards)
         or (new.game_awards_date is distinct from old.game_awards_date
             and public.xp_awards_total(new.game_awards) > 0) then
        new.games_completed := coalesce(old.games_completed, 0) + 1;
      end if;

      -- wallet_daily_login stamps this exactly once a day.
      if new.login_last_date is distinct from old.login_last_date
         and new.login_last_date is not null then
        new.active_days := coalesce(old.active_days, 0) + 1;
      end if;

      -- Recomputed here and not by the caller, so every definer path that
      -- touches a profile keeps the level honest without having to remember.
      new.xp_bonus :=
          1200 * coalesce((select count(*) from public.ratings r
                            where r.user_id = new.id and r.kind = 'album'), 0)
        +  300 * coalesce((select count(*) from public.ratings r
                            where r.user_id = new.id and r.kind = 'song'), 0)
        +  400 * coalesce(new.games_completed, 0)
        + 2000 * coalesce(new.active_days, 0);
      new.level := public.level_for_xp(coalesce(new.lifetime_xp, 0) + coalesce(new.xp_bonus, 0));
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_admin            := false;
    new.discs               := 0;
    new.streak_current      := 0;
    new.streak_best         := 0;
    new.streak_last_date    := null;
    new.streak_freezes      := 1;
    new.owned_themes        := '{classic}'::text[];
    new.owned_banners       := '{}'::text[];
    new.owned_tags          := '{}'::text[];
    new.owned_flairs        := '{}'::text[];
    new.owned_frames        := '{}'::text[];
    new.rating_awards_count := 0;
    new.lore_awards_count   := 0;
    new.game_awards_date    := null;
    new.game_awards         := '{}'::jsonb;
    new.game_plays_date     := null;
    new.game_plays          := '{}'::jsonb;
    new.spin_free_date      := null;
    new.login_streak        := 0;
    new.login_best          := 0;
    new.login_last_date     := null;
    new.banner_picks        := 0;
    new.album_picks         := 0;
    new.lifetime_xp         := 0;
    new.xp_bonus            := 0;
    new.games_completed     := 0;
    new.active_days         := 0;
    new.level               := 1;
    return new;
  end if;

  new.is_admin            := old.is_admin;
  new.discs               := old.discs;
  new.streak_current      := old.streak_current;
  new.streak_best         := old.streak_best;
  new.streak_last_date    := old.streak_last_date;
  new.streak_freezes      := old.streak_freezes;
  new.owned_themes        := old.owned_themes;
  new.owned_banners       := old.owned_banners;
  new.owned_tags          := old.owned_tags;
  new.owned_flairs        := old.owned_flairs;
  new.owned_frames        := old.owned_frames;
  new.rating_awards_date  := old.rating_awards_date;
  new.rating_awards_count := old.rating_awards_count;
  new.lore_awards_date    := old.lore_awards_date;
  new.lore_awards_count   := old.lore_awards_count;
  new.game_awards_date    := old.game_awards_date;
  new.game_awards         := old.game_awards;
  new.game_plays_date     := old.game_plays_date;
  new.game_plays          := old.game_plays;
  new.spin_free_date      := old.spin_free_date;
  new.login_streak        := old.login_streak;
  new.login_best          := old.login_best;
  new.login_last_date     := old.login_last_date;
  new.banner_picks        := old.banner_picks;
  new.album_picks         := old.album_picks;
  new.lifetime_xp         := old.lifetime_xp;
  -- WITHOUT THESE THREE LINES a client writes itself 10,000 active days,
  -- which is 20,000,000 XP and level 200 on a fresh account.
  new.xp_bonus            := old.xp_bonus;
  new.games_completed     := old.games_completed;
  new.active_days         := old.active_days;
  new.level               := old.level;

  if new.active_theme is not null
     and new.active_theme <> 'classic'
     and not (new.active_theme = any(coalesce(new.owned_themes, '{}'::text[]))) then
    new.active_theme := old.active_theme;
  end if;
  if new.active_banner is not null
     and not (new.active_banner = any(coalesce(new.owned_banners, '{}'::text[]))) then
    new.active_banner := old.active_banner;
  end if;
  if new.active_tag is not null
     and not (new.active_tag = any(coalesce(new.owned_tags, '{}'::text[]))) then
    new.active_tag := old.active_tag;
  end if;
  if new.active_flair is not null
     and not (new.active_flair = any(coalesce(new.owned_flairs, '{}'::text[]))) then
    new.active_flair := old.active_flair;
  end if;
  if new.active_frame is not null
     and not (new.active_frame = any(coalesce(new.owned_frames, '{}'::text[]))) then
    new.active_frame := old.active_frame;
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.wallet_award_game(p_game text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_today date := (now() at time zone 'utc')::date;
  v_amt   integer;
  v_cap   integer;
  v_used  integer;
  v_earn  integer := 0;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  case p_game
    when 'earworm'     then v_amt := 2000; v_cap := 3;
    when 'drop'        then v_amt := 3000; v_cap := 1;
    when 'tournament'  then v_amt := 1600; v_cap := 2;
    when 'achievement' then v_amt := 1600; v_cap := 5;
    when 'higherlower' then v_amt := 1600; v_cap := 3;
    when 'blitz'       then v_amt := 1600; v_cap := 3;
    when 'recall'      then v_amt := 1600; v_cap := 3;
    else raise exception 'Unknown game: %', p_game;
  end case;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.game_awards_date is distinct from v_today then
    p.game_awards_date := v_today;
    p.game_awards := '{}'::jsonb;
  end if;

  v_used := coalesce((p.game_awards ->> p_game)::integer, 0);
  if v_used < v_cap then
    v_earn := v_amt;
    p.game_awards := p.game_awards || jsonb_build_object(p_game, v_used + 1);
  end if;

  update public.profiles set
    discs            = coalesce(discs, 0) + v_earn,
    game_awards_date = p.game_awards_date,
    game_awards      = p.game_awards
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'earned', v_earn,
    'capped', (v_earn = 0),
    'discs',  p.discs,
    'streak_current', p.streak_current,
    'streak_best', p.streak_best,
    'streak_freezes', p.streak_freezes,
    'owned_themes', p.owned_themes,
    'owned_banners', p.owned_banners,
    'lifetime_xp', p.lifetime_xp, 'level', p.level
  );
end;
$function$
;

CREATE OR REPLACE FUNCTION public.wallet_buy(p_kind text, p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_cost  integer;
  v_owned text[];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select cost into v_cost from public.shop_items where kind = p_kind and key = p_key;
  if v_cost is null then raise exception 'No such item'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p_kind <> 'boost' then
    v_owned := case p_kind
      when 'theme'  then coalesce(p.owned_themes,  '{}'::text[])
      when 'banner' then coalesce(p.owned_banners, '{}'::text[])
      when 'tag'    then coalesce(p.owned_tags,    '{}'::text[])
      when 'flair'  then coalesce(p.owned_flairs,  '{}'::text[])
      when 'frame'  then coalesce(p.owned_frames,  '{}'::text[])
      else '{}'::text[] end;
    if p_key = any(v_owned) then raise exception 'Already owned'; end if;
  end if;

  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'Not enough Discs';
  end if;

  update public.profiles set
    discs = case when coalesce(is_admin, false) then discs else coalesce(discs, 0) - v_cost end,
    owned_themes  = case when p_kind = 'theme'  then array_append(coalesce(owned_themes,  '{}'::text[]), p_key) else owned_themes  end,
    owned_banners = case when p_kind = 'banner' then array_append(coalesce(owned_banners, '{}'::text[]), p_key) else owned_banners end,
    owned_tags    = case when p_kind = 'tag'    then array_append(coalesce(owned_tags,    '{}'::text[]), p_key) else owned_tags    end,
    owned_flairs  = case when p_kind = 'flair'  then array_append(coalesce(owned_flairs,  '{}'::text[]), p_key) else owned_flairs  end,
    owned_frames  = case when p_kind = 'frame'  then array_append(coalesce(owned_frames,  '{}'::text[]), p_key) else owned_frames  end,
    streak_freezes = case when p_kind = 'boost' and p_key = 'freeze'
                          then coalesce(streak_freezes, 0) + 1 else streak_freezes end
  where id = v_me
  returning * into p;

  return jsonb_build_object('ok', true, 'discs', p.discs,
                            'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners,
                            'owned_tags', p.owned_tags, 'owned_flairs', p.owned_flairs,
                            'owned_frames', p.owned_frames,
                            'streak_freezes', p.streak_freezes,
                            'album_picks', p.album_picks,
                            'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $function$
;

CREATE OR REPLACE FUNCTION public.wallet_claim_milestone(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_n      integer;
  v_have   integer;
  v_artist text;
  v_amt    integer := 0;
  v_items  text[];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_key is null then raise exception 'No milestone given'; end if;

  if p_key ~ '^albums:[0-9]+$' then
    v_n := split_part(p_key, ':', 2)::integer;
    v_amt := case v_n
      when 1   then 500     when 5   then 1000
      when 10  then 2500    when 25  then 6000
      when 50  then 12000   when 100 then 25000
      when 250 then 50000   when 500 then 100000
      else 0 end;
    if v_amt = 0 then raise exception 'Unknown milestone: %', p_key; end if;

    select count(*) into v_have
      from public.ratings where user_id = v_me and kind = 'album';
    if v_have < v_n then
      raise exception 'Not there yet — % of % albums', v_have, v_n;
    end if;

  -- Completionist. The server cannot know an artist's full discography, but it
  -- can check you have rated albums by them — and, since the artist on a rating
  -- is written by the client, that no rating pays towards two discographies.
  elsif p_key ~ '^comp:[A-Za-z0-9]+$' then
    v_artist := split_part(p_key, ':', 2);
    -- The same lock limit_comp_claims takes, held from here: two claims at once
    -- would otherwise both count the same unused ratings.
    perform pg_advisory_xact_lock(hashtextextended('comp_claims:' || v_me::text, 0));
    select array_agg(r.item_id) into v_items
      from public.ratings r
     where r.user_id = v_me and r.kind = 'album'
       and r.data ->> 'artistId' = v_artist
       and not exists (select 1 from public.milestone_comp_items m
                        where m.user_id = v_me and m.item_id = r.item_id);
    v_have := coalesce(array_length(v_items, 1), 0);
    if v_have < 2 then
      raise exception 'Rate at least two of their albums first';
    end if;
    v_amt := least(v_have, 15) * 800;

  else
    raise exception 'Unknown milestone: %', p_key;
  end if;

  -- One claim per milestone, forever. The primary key is the enforcement.
  insert into public.milestone_claims (user_id, key, awarded)
  values (v_me, p_key, v_amt)
  on conflict (user_id, key) do nothing;

  if not found then
    select * into p from public.profiles where id = v_me;
    return jsonb_build_object('ok', false, 'already', true, 'earned', 0,
                              'discs', p.discs, 'lifetime_xp', p.lifetime_xp,
                              'level', p.level);
  end if;

  if v_items is not null then
    insert into public.milestone_comp_items (user_id, item_id, key)
    select v_me, unnest(v_items), p_key
    on conflict (user_id, item_id) do nothing;
  end if;

  update public.profiles set discs = coalesce(discs, 0) + v_amt
   where id = v_me returning * into p;

  return jsonb_build_object('ok', true, 'already', false, 'key', p_key,
                            'earned', v_amt, 'discs', p.discs,
                            'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $function$
;

CREATE OR REPLACE FUNCTION public.wallet_daily_login()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_today  date := (now() at time zone 'utc')::date;
  v_gap    integer;
  v_earn   integer := 0;
  v_pick   boolean := false;
  v_first  boolean := false;
  v_pos    integer;
  v_cycle  integer;
  v_kind   text := 'discs';
  v_label  text;
  v_tag    text;
  v_roll   integer;
  v_picks  integer := 0;
  -- Disc days. Days 5 and 7 are not Discs in either week; 0 there.
  v_ladder integer[] := array[1500, 2000, 2500, 3000, 0, 25000, 0];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.login_last_date = v_today then
    return jsonb_build_object(
      'earned', 0, 'claimed_already', true, 'album_pick', false,
      'login_streak', p.login_streak, 'login_best', p.login_best,
      'login_last_date', p.login_last_date, 'replay_unlocked', p.replay_unlocked,
      'album_picks', p.album_picks, 'discs', p.discs);
  end if;

  v_first := p.login_last_date is null;
  v_gap := case when p.login_last_date is null then null else v_today - p.login_last_date end;

  if v_gap = 1 then p.login_streak := p.login_streak + 1; else p.login_streak := 1; end if;
  p.login_best := greatest(coalesce(p.login_best, 0), p.login_streak);
  p.login_last_date := v_today;

  v_pos   := ((p.login_streak - 1) % 7) + 1;
  v_cycle := (p.login_streak - 1) / 7;          -- 0 = the first week of this run
  v_earn  := v_ladder[v_pos];

  if v_pos = 5 then
    if v_cycle = 0 then
      v_kind := 'wrapped'; v_label := 'VINALL Wrapped';
      p.replay_unlocked := true;
    elsif not ('profit' = any(coalesce(p.owned_tags, '{}'::text[]))) then
      v_kind := 'tag'; v_tag := 'profit'; v_label := 'I GOT TOO MUCH PROFIT';
      p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), 'profit');
    else
      v_kind := 'discs'; v_earn := 10000; v_label := '10,000 Discs';
    end if;
  elsif v_pos = 7 then
    if v_cycle = 0 then
      v_kind := 'grand'; v_label := 'Album of your choice + IT''S VIRJI ISN''T IT';
      v_picks := 1;
      if not ('virji' = any(coalesce(p.owned_tags, '{}'::text[]))) then
        p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), 'virji');
        v_tag := 'virji';
      end if;
    else
      -- The box. 1000 slots: 400 15k · 250 30k · 150 one record · 120 a tag
      -- you do not own · 60 60k · 20 three records. Expected Discs-equivalent
      -- is well under a week of play, and it lands once a week at most.
      v_kind := 'mystery';
      v_roll := floor(random() * 1000)::int;
      if v_roll < 400 then v_earn := 15000; v_label := '15,000 Discs';
      elsif v_roll < 650 then v_earn := 30000; v_label := '30,000 Discs';
      elsif v_roll < 800 then v_picks := 1; v_label := 'An album of your choice';
      elsif v_roll < 920 then
        select s.key, s.name into v_tag, v_label from public.shop_items s
        where s.kind = 'tag' and not (s.key = any(coalesce(p.owned_tags, '{}'::text[])))
        order by random() limit 1;
        if v_tag is null then v_earn := 30000; v_label := '30,000 Discs';
        else p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), v_tag); end if;
      elsif v_roll < 980 then v_earn := 60000; v_label := '60,000 Discs';
      else v_picks := 3; v_label := 'Three albums of your choice';
      end if;
    end if;
  end if;

  if v_picks > 0 then
    v_pick := true;
    p.album_picks := coalesce(p.album_picks, 0) + v_picks;
  end if;

  update public.profiles set
    discs           = coalesce(discs, 0) + v_earn,
    login_streak    = p.login_streak,
    login_best      = p.login_best,
    login_last_date = p.login_last_date,
    album_picks     = p.album_picks,
    owned_tags      = p.owned_tags,
    replay_unlocked = p.replay_unlocked
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'earned', v_earn, 'claimed_already', false, 'album_pick', v_pick, 'picks', v_picks,
    'first_ever', v_first, 'day', v_pos, 'cycle', v_cycle,
    'granted', jsonb_build_object('kind', v_kind, 'label', v_label, 'tag', v_tag, 'picks', v_picks, 'discs', v_earn),
    'login_streak', p.login_streak, 'login_best', p.login_best,
    'login_last_date', p.login_last_date, 'replay_unlocked', p.replay_unlocked,
    'album_picks', p.album_picks, 'discs', p.discs,
    'owned_tags', p.owned_tags,
    'owned_banners', p.owned_banners, 'owned_themes', p.owned_themes,
    'streak_current', p.streak_current, 'streak_best', p.streak_best,
    'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $function$
;

CREATE OR REPLACE FUNCTION public.wallet_level()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select jsonb_build_object(
    'level', p.level,
    'xp', coalesce(p.lifetime_xp, 0) + coalesce(p.xp_bonus, 0),
    'discs_xp', p.lifetime_xp,
    'bonus_xp', p.xp_bonus,
    'albums', (select count(*) from public.ratings r where r.user_id = p.id and r.kind = 'album'),
    'songs',  (select count(*) from public.ratings r where r.user_id = p.id and r.kind = 'song'),
    'games',  p.games_completed,
    'days',   p.active_days,
    'weights', public.xp_weights(),
    'floor', public.xp_floor(p.level),
    'next', public.xp_floor(p.level + 1),
    'step', public.xp_step(p.level),
    'into', (coalesce(p.lifetime_xp, 0) + coalesce(p.xp_bonus, 0)) - public.xp_floor(p.level),
    'discs', p.discs)
  from public.profiles p where p.id = auth.uid();
$function$
;

CREATE OR REPLACE FUNCTION public.wallet_spin()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_cost   integer := 5000;
  v_today  date := (now() at time zone 'utc')::date;
  v_free   boolean := false;
  v_pay    integer;
  v_total  integer;
  v_roll   integer;
  v_acc    integer := 0;
  v_item   public.spin_items;
  v_gain   integer := 0;
  v_dupe   boolean := false;
  v_ref    text;
  v_shown  text;
  v_shop_cost integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.spin_free_date is distinct from v_today then
    v_free  := true;
    v_cost  := 0;
    p.spin_free_date := v_today;
  end if;

  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'That costs % Discs', v_cost;
  end if;

  select sum(weight) into v_total from public.spin_items;
  if coalesce(v_total, 0) < 1 then raise exception 'Nothing to win'; end if;

  v_roll := floor(random() * v_total) + 1;
  for v_item in select * from public.spin_items order by key loop
    v_acc := v_acc + v_item.weight;
    exit when v_acc >= v_roll;
  end loop;

  if not coalesce(p.is_admin, false) then
    p.discs := p.discs - v_cost;
  end if;

  v_ref   := v_item.ref;
  v_shown := v_item.label;
  v_pay   := v_item.amount;

  if v_item.kind = 'discs' then
    p.discs := p.discs + v_pay;
    v_gain := v_pay;

  elsif v_item.kind = 'picks' then
    p.album_picks := coalesce(p.album_picks, 0) + v_item.amount;

  elsif v_item.kind = 'tag' then
    select key into v_ref
      from public.shop_items
     where kind = 'tag'
       and not (key = any(coalesce(p.owned_tags, '{}'::text[])))
     order by random() limit 1;

    if v_ref is null then
      -- Every tag already owned. No item to price a duplicate against, so
      -- the tier's flat amount is what is left to pay.
      v_dupe := true;
      v_ref  := null;
      p.discs := p.discs + v_pay;
      v_gain := v_pay;
    else
      select name into v_shown from public.shop_items where kind = 'tag' and key = v_ref;
      p.owned_tags := (select array(select distinct unnest(coalesce(p.owned_tags, '{}'::text[]) || v_ref)));
    end if;

  elsif v_item.kind in ('theme', 'banner', 'flair', 'frame') then
    if v_ref = any(coalesce(
         case v_item.kind
           when 'theme'  then p.owned_themes
           when 'banner' then p.owned_banners
           when 'flair'  then p.owned_flairs
           else p.owned_frames end, '{}'::text[])) then
      v_dupe := true;
      select cost into v_shop_cost from public.shop_items where kind = v_item.kind and key = v_ref;
      v_pay := greatest(1, round(coalesce(v_shop_cost, v_item.amount) * 0.5));
      p.discs := p.discs + v_pay;
      v_gain := v_pay;
    elsif v_item.kind = 'theme' then
      p.owned_themes := (select array(select distinct unnest(coalesce(p.owned_themes, '{}'::text[]) || v_ref)));
    elsif v_item.kind = 'banner' then
      p.owned_banners := (select array(select distinct unnest(coalesce(p.owned_banners, '{}'::text[]) || v_ref)));
    elsif v_item.kind = 'flair' then
      p.owned_flairs := (select array(select distinct unnest(coalesce(p.owned_flairs, '{}'::text[]) || v_ref)));
    else
      p.owned_frames := (select array(select distinct unnest(coalesce(p.owned_frames, '{}'::text[]) || v_ref)));
    end if;
  end if;

  update public.profiles set
    discs           = p.discs,
    spin_free_date  = p.spin_free_date,
    owned_themes  = p.owned_themes,
    owned_banners = p.owned_banners,
    owned_tags    = p.owned_tags,
    owned_flairs  = p.owned_flairs,
    owned_frames  = p.owned_frames,
    album_picks   = p.album_picks
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'cost', case when coalesce(p.is_admin, false) then 0 else v_cost end,
    'free', v_free,
    'key', v_item.key, 'kind', v_item.kind, 'label', v_item.label,
    'granted', v_shown, 'ref', v_ref, 'tier', v_item.tier,
    'gained', v_gain, 'duplicate', v_dupe,
    'picks', case when v_item.kind = 'picks' then v_item.amount else 0 end,
    'discs', p.discs, 'album_picks', p.album_picks,
    'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners,
    'owned_tags', p.owned_tags, 'owned_flairs', p.owned_flairs,
    'owned_frames', p.owned_frames,
    'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $function$
;

CREATE OR REPLACE FUNCTION public.xp_awards_total(p jsonb)
 RETURNS integer
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case when jsonb_typeof(coalesce(p, '{}'::jsonb)) <> 'object' then 0
         else coalesce((select sum((value)::text::integer)
                          from jsonb_each_text(p) as t(key, value)
                         where value ~ '^[0-9]+$'), 0) end;
$function$
;

CREATE OR REPLACE FUNCTION public.xp_bonus_for(p_user uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select
      1200 * coalesce((select count(*) from public.ratings r
                        where r.user_id = p_user and r.kind = 'album'), 0)
    +  300 * coalesce((select count(*) from public.ratings r
                        where r.user_id = p_user and r.kind = 'song'), 0)
    +  400 * coalesce((select games_completed from public.profiles where id = p_user), 0)
    + 2000 * coalesce((select active_days     from public.profiles where id = p_user), 0);
$function$
;

CREATE OR REPLACE FUNCTION public.xp_floor(p_level integer)
 RETURNS bigint
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare v_total bigint := 0; i integer;
begin
  for i in 1 .. greatest(p_level, 1) - 1 loop
    v_total := v_total + public.xp_step(i);
  end loop;
  return v_total;
end $function$
;

CREATE OR REPLACE FUNCTION public.xp_step(p_level integer)
 RETURNS bigint
 LANGUAGE sql
 IMMUTABLE
AS $function$ select greatest(1, round(1500 * power(greatest(p_level, 1), 1.6)))::bigint; $function$
;

CREATE OR REPLACE FUNCTION public.xp_weights()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
AS $function$ select jsonb_build_object('album', 1200, 'song', 300, 'game', 400, 'day', 2000) $function$
;
grant execute on function public.collection_leaderboard(integer) to authenticated;
drop trigger if exists zz_level_floor_trg on public.profiles;
CREATE TRIGGER zz_level_floor_trg BEFORE INSERT OR UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION hold_level_floor();
commit;
