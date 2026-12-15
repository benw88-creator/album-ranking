-- ============================================================================
-- XP and levels removed (owner, 2026-12-11). Discs are the only reward.
--
-- The UI stopped showing levels on 2026-12-06; this takes out the machinery:
--   * pin_profile_economy no longer computes xp_bonus, games_completed,
--     active_days or level (they existed only to feed the level)
--   * the level-floor trigger, wallet_level() and the curve functions go
--   * every wallet_* / collection_press answer stops carrying 'level'
--   * collection_leaderboard stops returning a level column
--
-- KEPT, on purpose:
--   * Disc balances: nothing here writes discs.
--   * lifetime_xp: despite the name it is "every Disc ever earned" (the pin
--     trigger adds each rise in the balance), printed as Lifetime Discs. It is
--     a Disc statistic, not XP.
--   * the columns level, level_floor, xp_bonus, games_completed, active_days
--     stay, inert and unread, under the no-destructive-migration rule; clients
--     still cannot write them. Dropping them is one statement once the owner
--     wants it, after a dump.
-- Streaks, achievements (milestone_claims) and cosmetics are untouched.
--
-- Idempotent. Rollback: supabase/rollback/20261211130000_remove_levels_rollback.sql
-- ============================================================================
begin;

-- ---------------------------------------------------------------- pin trigger
-- SECURITY INVOKER, never definer: the escape hatch is current_user, and in a
-- definer function current_user is the owner, so every client write would pass
-- (20261015000000 set it; a definer copy here opened Lab for 2026-12-11 21:10-21:40).
create or replace function public.pin_profile_economy()
returns trigger language plpgsql security invoker
set search_path = public, pg_temp as $$
begin
  if current_user not in ('authenticated', 'anon') then
    -- Every Disc ever earned (the Lifetime Discs tile). Spending never lowers it.
    if tg_op = 'UPDATE' and coalesce(new.discs, 0) > coalesce(old.discs, 0) then
      new.lifetime_xp := coalesce(old.lifetime_xp, 0) + (coalesce(new.discs, 0) - coalesce(old.discs, 0));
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
    -- inert columns (see header)
    new.xp_bonus := 0; new.games_completed := 0; new.active_days := 0; new.level := 1;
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
  -- inert columns (see header): frozen so a client cannot write junk into them
  new.xp_bonus := old.xp_bonus; new.games_completed := old.games_completed;
  new.active_days := old.active_days; new.level := old.level;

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
end $$;

-- ---------------------------------------------------------------- level floor
drop trigger if exists zz_level_floor_trg on public.profiles;
drop function if exists public.hold_level_floor();

-- ---------------------------------------------------------------- answers
-- Each wallet answer ends `'lifetime_xp', p.lifetime_xp, 'level', p.level)`.
-- Rewritten from the live definition so nothing else in these long bodies is
-- retyped (the launch migrations record what retyping from a stale copy cost).
do $$
declare r record; v_def text; v_new text;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('wallet_award_game', 'wallet_buy', 'wallet_claim_milestone',
                         'wallet_daily_login', 'wallet_spin', 'collection_press')
  loop
    v_def := pg_get_functiondef(r.oid);
    v_new := regexp_replace(v_def, ',\s*''level'',\s*p\.level\M', '', 'g');
    if v_new <> v_def then execute v_new; end if;
  end loop;
end $$;

-- ---------------------------------------------------------------- leaderboard
drop function if exists public.collection_leaderboard(integer);
create function public.collection_leaderboard(p_limit integer default 25)
returns table (user_id uuid, username text, avatar_url text, net_worth bigint, owned bigint)
language sql security definer stable
set search_path = public, pg_temp
as $$
  select c.user_id,
         coalesce(pr.username, 'someone'),
         coalesce(pr.avatar_url, ''),
         sum(c.price)::bigint,
         count(*)::bigint
  from public.collection c
  join public.profiles pr on pr.id = c.user_id
  group by c.user_id, pr.username, pr.avatar_url
  order by sum(c.price) desc
  limit greatest(1, least(coalesce(p_limit, 25), 100));
$$;
revoke all on function public.collection_leaderboard(integer) from public, anon;
grant execute on function public.collection_leaderboard(integer) to authenticated;

-- ---------------------------------------------------------------- the curve
drop function if exists public.wallet_level();
drop function if exists public.xp_bonus_for(uuid);
drop function if exists public.xp_awards_total(jsonb);
drop function if exists public.level_for_xp(bigint);
drop function if exists public.xp_floor(integer);
drop function if exists public.xp_step(integer);
drop function if exists public.xp_weights();

-- ---------------------------------------------------------------- guards
do $$
declare v text;
begin
  select string_agg(p.proname, ', ') into v
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (p.prosrc ~ '(level_for_xp|xp_floor|xp_step|xp_weights|xp_bonus_for|xp_awards_total|wallet_level|level_floor)'
          or p.prosrc ~ '''level'',\s*p\.level');
  if v is not null then raise exception 'still referring to the level system: %', v; end if;
  if (select prosecdef from pg_proc where oid = 'public.pin_profile_economy()'::regprocedure) then
    raise exception 'pin_profile_economy must be security invoker';
  end if;
  if exists (select 1 from pg_trigger where tgrelid = 'public.profiles'::regclass and tgname = 'zz_level_floor_trg') then
    raise exception 'level floor trigger still present';
  end if;
end $$;

commit;
