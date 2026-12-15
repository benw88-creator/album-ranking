-- 2026-12-15 (owner): reward economy cleanup for 1.0.2. Lab first, then the prod run list.
-- * Day 7 of every login week (week one included) grants one Shop cosmetic of the user's choice
--   (profiles.cosmetic_picks, spent by cosmetic_choice_claim), or 30,000 Discs if every eligible
--   cosmetic is already owned. Week one keeps the IT'S VIRJI ISN'T IT tag. Mystery Box removed.
-- * Eligible = shop_items theme/banner/tag/flair/frame with cost > 0 that the user does not own
--   (achievement-exclusive cosmetics are not in shop_items or cost 0; retired themes, theme_look(k) <> k,
--   are excluded, and owning a retired theme counts as owning the one it became, as in wallet_spin).
-- * Spin: '1 album, free' -> 20,000 Discs, '3 albums, free' -> 75,000 Discs, same weights.
-- Streaks, balances and ownership are untouched (album_picks kept as stored, no longer granted).
-- Idempotent. Rollback: supabase/rollback/20261215190000_cosmetic_choice_rewards_rollback.sql
begin;

alter table public.profiles add column if not exists cosmetic_picks integer not null default 0;
alter table public.profiles drop constraint if exists profiles_cosmetic_picks_check;
alter table public.profiles add constraint profiles_cosmetic_picks_check check (cosmetic_picks >= 0);

-- Clients cannot write it (same pin as every economy column).
CREATE OR REPLACE FUNCTION public.pin_profile_economy()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if current_user not in ('authenticated', 'anon') then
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
    new.spin_last_at        := null;
    new.spin_last           := null;
    new.login_streak        := 0;
    new.login_best          := 0;
    new.login_last_date     := null;
    new.banner_picks        := 0;
    new.album_picks         := 0;
    new.cosmetic_picks      := 0;
    new.lifetime_xp         := 0;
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
  new.spin_last_at        := old.spin_last_at;
  new.spin_last           := old.spin_last;
  new.login_streak        := old.login_streak;
  new.login_best          := old.login_best;
  new.login_last_date     := old.login_last_date;
  new.banner_picks        := old.banner_picks;
  new.album_picks         := old.album_picks;
  new.cosmetic_picks      := old.cosmetic_picks;
  new.lifetime_xp         := old.lifetime_xp;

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
end $function$;

-- How many eligible cosmetics this profile does not own yet.
create or replace function public.cosmetic_choice_left(p public.profiles)
returns integer language sql stable set search_path = public, pg_temp as $$
  select count(*)::int from public.shop_items s
   where s.cost > 0 and s.kind in ('theme', 'banner', 'tag', 'flair', 'frame')
     and (s.kind <> 'theme' or public.theme_look(s.key) = s.key)   -- retired themes are not sold
     and not (s.key = any(coalesce(case s.kind
       when 'theme' then array(select public.theme_look(k) from unnest(p.owned_themes) k) when 'banner' then p.owned_banners when 'tag' then p.owned_tags
       when 'flair' then p.owned_flairs when 'frame' then p.owned_frames end, '{}'::text[])))
$$;
revoke all on function public.cosmetic_choice_left(public.profiles) from public, anon, authenticated;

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
  v_first  boolean := false;
  v_pos    integer;
  v_cycle  integer;
  v_kind   text := 'discs';
  v_label  text;
  v_tag    text;
  -- Disc days. Days 5 and 7 are not Discs in either week; 0 there.
  v_ladder integer[] := array[1500, 2000, 2500, 3000, 0, 25000, 0];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.login_last_date = v_today then
    return jsonb_build_object(
      'earned', 0, 'claimed_already', true,
      'login_streak', p.login_streak, 'login_best', p.login_best,
      'login_last_date', p.login_last_date, 'replay_unlocked', p.replay_unlocked,
      'cosmetic_picks', p.cosmetic_picks, 'discs', p.discs);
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
    -- 2026-12-15: every seventh day is one Shop cosmetic of the user's choice (claimed with
    -- cosmetic_choice_claim), or 30,000 Discs when every eligible cosmetic is already owned.
    -- Week one keeps its IT'S VIRJI ISN'T IT tag.
    v_earn := 0;
    if v_cycle = 0 and not ('virji' = any(coalesce(p.owned_tags, '{}'::text[]))) then
      p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), 'virji');
      v_tag := 'virji';
    end if;
    if public.cosmetic_choice_left(p) > coalesce(p.cosmetic_picks, 0) then
      v_kind := 'choice'; v_label := 'A cosmetic of your choice';
      p.cosmetic_picks := coalesce(p.cosmetic_picks, 0) + 1;
    else
      v_kind := 'discs'; v_earn := 30000; v_label := '30,000 Discs';
    end if;
  end if;

  update public.profiles set
    discs           = coalesce(discs, 0) + v_earn,
    login_streak    = p.login_streak,
    login_best      = p.login_best,
    login_last_date = p.login_last_date,
    cosmetic_picks  = p.cosmetic_picks,
    owned_tags      = p.owned_tags,
    replay_unlocked = p.replay_unlocked
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'earned', v_earn, 'claimed_already', false,
    'first_ever', v_first, 'day', v_pos, 'cycle', v_cycle,
    'granted', jsonb_build_object('kind', v_kind, 'label', v_label, 'tag', v_tag, 'discs', v_earn),
    'login_streak', p.login_streak, 'login_best', p.login_best,
    'login_last_date', p.login_last_date, 'replay_unlocked', p.replay_unlocked,
    'cosmetic_picks', p.cosmetic_picks, 'discs', p.discs,
    'owned_tags', p.owned_tags,
    'owned_banners', p.owned_banners, 'owned_themes', p.owned_themes,
    'streak_current', p.streak_current, 'streak_best', p.streak_best,
    'lifetime_xp', p.lifetime_xp);
end $function$;

/* Spend one pick on an eligible cosmetic. p_kind null = take 30,000 Discs, allowed only when
   nothing eligible is left. Row lock + a pick that must exist = no duplicate rewards. */
create or replace function public.cosmetic_choice_claim(p_kind text, p_key text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); p public.profiles; v_cost integer; v_disc integer := 0;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;
  if coalesce(p.cosmetic_picks, 0) < 1 then raise exception 'No pick to spend'; end if;
  if p_kind is null then
    if public.cosmetic_choice_left(p) > 0 then raise exception 'Choose a cosmetic'; end if;
    v_disc := 30000;
  else
    select cost into v_cost from public.shop_items where kind = p_kind and key = p_key
       and kind in ('theme', 'banner', 'tag', 'flair', 'frame');
    if v_cost is null or v_cost <= 0 or (p_kind = 'theme' and public.theme_look(p_key) <> p_key) then
      raise exception 'Not available as a pick';
    end if;
    if p_key = any(coalesce(case p_kind when 'theme' then array(select public.theme_look(k) from unnest(p.owned_themes) k) when 'banner' then p.owned_banners
        when 'tag' then p.owned_tags when 'flair' then p.owned_flairs when 'frame' then p.owned_frames end, '{}'::text[])) then
      raise exception 'Already owned';
    end if;
  end if;
  update public.profiles set
    cosmetic_picks = cosmetic_picks - 1,
    discs         = coalesce(discs, 0) + v_disc,
    owned_themes  = case when p_kind = 'theme'  then array_append(coalesce(owned_themes,  '{}'::text[]), p_key) else owned_themes  end,
    owned_banners = case when p_kind = 'banner' then array_append(coalesce(owned_banners, '{}'::text[]), p_key) else owned_banners end,
    owned_tags    = case when p_kind = 'tag'    then array_append(coalesce(owned_tags,    '{}'::text[]), p_key) else owned_tags    end,
    owned_flairs  = case when p_kind = 'flair'  then array_append(coalesce(owned_flairs,  '{}'::text[]), p_key) else owned_flairs  end,
    owned_frames  = case when p_kind = 'frame'  then array_append(coalesce(owned_frames,  '{}'::text[]), p_key) else owned_frames  end
  where id = v_me returning * into p;
  return jsonb_build_object('ok', true, 'kind', p_kind, 'key', p_key, 'discs_added', v_disc,
    'cosmetic_picks', p.cosmetic_picks, 'discs', p.discs,
    'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners, 'owned_tags', p.owned_tags,
    'owned_flairs', p.owned_flairs, 'owned_frames', p.owned_frames);
end $$;
revoke all on function public.cosmetic_choice_claim(text, text) from public, anon;
grant execute on function public.cosmetic_choice_claim(text, text) to authenticated;

-- Spin: album prizes become Discs at the same weights (keys renamed; the pool is read by key).
delete from public.spin_items where key in ('picks1', 'picks3');
insert into public.spin_items (key, kind, label, amount, ref, weight, tier) values
  ('d_20k',     'discs', '20,000 Discs',    20000, null,       25, 'legendary'),
  ('d_75k',     'discs', '75,000 Discs',    75000, null,        3, 'mythic')
on conflict (key) do update set kind = excluded.kind, label = excluded.label, amount = excluded.amount,
  ref = excluded.ref, weight = excluded.weight, tier = excluded.tier;
alter table public.spin_items drop constraint if exists spin_items_kind_check;
alter table public.spin_items add constraint spin_items_kind_check
  check (kind = any (array['discs', 'theme', 'banner', 'flair', 'frame', 'tag']));

CREATE OR REPLACE FUNCTION public.wallet_spin(p_nonce text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me     uuid := auth.uid();
  v_every  interval := interval '6 hours';
  v_now    timestamptz := now();
  p        public.profiles;
  v_pay    integer;
  v_total  integer;
  v_roll   integer;
  v_acc    integer := 0;
  v_item   public.spin_items;
  v_gain   integer := 0;
  v_dupe   boolean := false;
  v_ref    text;
  v_shown  text;
  v_cost   integer;
  v_owned  text[];
  v_res    jsonb;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_nonce is not null and length(p_nonce) > 64 then raise exception 'Bad nonce'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  -- A retry of a spin that already landed answers with that spin, unchanged.
  if p_nonce is not null and p.spin_last is not null and p.spin_last->>'nonce' = p_nonce then
    return p.spin_last || jsonb_build_object('replay', true, 'server_now', v_now,
      'discs', p.discs, 'album_picks', p.album_picks,
      'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners, 'owned_tags', p.owned_tags,
      'owned_flairs', p.owned_flairs, 'owned_frames', p.owned_frames, 'lifetime_xp', p.lifetime_xp);
  end if;

  if p.spin_last_at is not null and p.spin_last_at + v_every > v_now then
    raise exception 'Next free spin at %', to_char((p.spin_last_at + v_every) at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
      using errcode = 'P0001', hint = 'spin_cooldown';
  end if;

  select sum(weight) into v_total from public.spin_items;
  if coalesce(v_total, 0) < 1 then raise exception 'Nothing to win'; end if;

  v_roll := floor(random() * v_total) + 1;
  for v_item in select * from public.spin_items order by key loop
    v_acc := v_acc + v_item.weight;
    exit when v_acc >= v_roll;
  end loop;

  v_ref   := v_item.ref;
  v_shown := v_item.label;
  v_pay   := v_item.amount;

  if v_item.kind = 'discs' then
    p.discs := coalesce(p.discs, 0) + v_pay;
    v_gain := v_pay;

  elsif v_item.kind = 'tag' then
    select key, name into v_ref, v_shown
      from public.shop_items
     where kind = 'tag'
       and not (key = any(coalesce(p.owned_tags, '{}'::text[])))
     order by random() limit 1;
    if v_ref is null then
      v_dupe := true;
      v_shown := v_item.label;
      p.discs := coalesce(p.discs, 0) + v_pay;
      v_gain := v_pay;
    else
      p.owned_tags := (select array(select distinct unnest(coalesce(p.owned_tags, '{}'::text[]) || v_ref)));
    end if;

  elsif v_item.kind in ('theme', 'flair', 'frame') then
    v_owned := case v_item.kind
      when 'theme' then (select array(select public.theme_look(k) from unnest(coalesce(p.owned_themes, '{}'::text[])) k))
      when 'flair' then coalesce(p.owned_flairs, '{}'::text[])
      else coalesce(p.owned_frames, '{}'::text[]) end;
    if v_ref = any(v_owned) then
      v_dupe := true;
      select cost into v_cost from public.shop_items where kind = v_item.kind and key = v_ref;
      v_pay := greatest(1, round(coalesce(v_cost, v_item.amount) * 0.5));
      p.discs := coalesce(p.discs, 0) + v_pay;
      v_gain := v_pay;
    elsif v_item.kind = 'theme' then
      p.owned_themes := (select array(select distinct unnest(coalesce(p.owned_themes, '{}'::text[]) || v_ref)));
    elsif v_item.kind = 'flair' then
      p.owned_flairs := (select array(select distinct unnest(coalesce(p.owned_flairs, '{}'::text[]) || v_ref)));
    else
      p.owned_frames := (select array(select distinct unnest(coalesce(p.owned_frames, '{}'::text[]) || v_ref)));
    end if;
  else
    raise exception 'Unknown prize kind %', v_item.kind;
  end if;

  v_res := jsonb_build_object(
    'nonce', p_nonce, 'at', v_now, 'next_at', v_now + v_every,
    'cost', 0, 'free', true,
    'key', v_item.key, 'kind', v_item.kind, 'label', v_item.label,
    'granted', v_shown, 'ref', v_ref, 'tier', v_item.tier,
    'gained', v_gain, 'duplicate', v_dupe);

  update public.profiles set
    discs          = p.discs,
    spin_free_date = (v_now at time zone 'utc')::date,
    spin_last_at   = v_now,
    spin_last      = v_res,
    owned_themes   = p.owned_themes,
    owned_tags     = p.owned_tags,
    owned_flairs   = p.owned_flairs,
    owned_frames   = p.owned_frames,
    album_picks    = p.album_picks
  where id = v_me
  returning * into p;

  return v_res || jsonb_build_object('server_now', v_now,
    'discs', p.discs, 'album_picks', p.album_picks,
    'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners,
    'owned_tags', p.owned_tags, 'owned_flairs', p.owned_flairs,
    'owned_frames', p.owned_frames, 'lifetime_xp', p.lifetime_xp);
end $function$;

-- Guards, as in 20261212210000 (value per spin stays inside the bounds).
do $$
declare
  v_total numeric; v_tag numeric; v_new numeric; v_full numeric; r record;
begin
  select sum(weight) into v_total from public.spin_items;
  if v_total <> 1000 then raise exception 'spin weights sum to %, expected 1000', v_total; end if;

  for r in select * from public.spin_items where kind in ('theme','flair','frame') loop
    if not exists (select 1 from public.shop_items s where s.kind = r.kind and s.key = r.ref) then
      raise exception 'spin item % grants % %, not a shop item', r.key, r.kind, r.ref;
    end if;
    if r.kind = 'theme' and public.theme_look(r.ref) <> r.ref then
      raise exception 'spin item % grants a retired theme %', r.key, r.ref;
    end if;
  end loop;
  if exists (select 1 from public.spin_items where kind = 'banner') then
    raise exception 'banners are not in the 1.0.2 pool';
  end if;

  select avg(cost) into v_tag from public.shop_items where kind = 'tag';
  -- New account: Discs + cosmetics at shop price (+ average tag). 
  select sum(i.weight * case
      when i.kind = 'discs' then i.amount
      when i.kind = 'tag' then v_tag
      when i.kind in ('theme','flair','frame') then (select s.cost from public.shop_items s where s.kind = i.kind and s.key = i.ref)
      else 0 end) / 1000.0
    into v_new from public.spin_items i;
  -- Everything owned: duplicates at half price, tag at its flat amount.
  select sum(i.weight * case
      when i.kind in ('discs','tag') then i.amount
      when i.kind in ('theme','flair','frame') then round((select s.cost from public.shop_items s where s.kind = i.kind and s.key = i.ref) * 0.5)
      else 0 end) / 1000.0
    into v_full from public.spin_items i;
  raise notice 'spin value per spin: new account %, all owned %', round(v_new), round(v_full);
  if v_new not between 8000 and 13000 then raise exception 'spin value % outside 8k-13k', v_new; end if;
  if v_full not between 6000 and 13000 then raise exception 'spin value (all owned) % outside 6k-13k', v_full; end if;
end $$;
commit;
