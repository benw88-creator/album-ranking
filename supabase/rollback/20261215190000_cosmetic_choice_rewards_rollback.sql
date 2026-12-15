-- Rollback of 20261215190000_cosmetic_choice_rewards: previous wallet_daily_login, wallet_spin,
-- pin_profile_economy and the two album Spin rows. cosmetic_picks column and cosmetic_choice_* kept
-- (dropping them would lose unclaimed picks); claims stop because no new picks are granted.
begin;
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
    'lifetime_xp', p.lifetime_xp);
end $function$;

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

  elsif v_item.kind = 'picks' then
    p.album_picks := coalesce(p.album_picks, 0) + v_item.amount;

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
    'gained', v_gain, 'duplicate', v_dupe,
    'picks', case when v_item.kind = 'picks' then v_item.amount else 0 end);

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

alter table public.spin_items drop constraint if exists spin_items_kind_check;
alter table public.spin_items add constraint spin_items_kind_check
  check (kind = any (array['discs', 'theme', 'banner', 'flair', 'frame', 'tag', 'picks']));
delete from public.spin_items where key in ('d_20k', 'd_75k');
insert into public.spin_items (key, kind, label, amount, ref, weight, tier) values
  ('picks1', 'picks', '1 album, free', 1, null, 25, 'legendary'),
  ('picks3', 'picks', '3 albums, free', 3, null, 3, 'mythic')
on conflict (key) do nothing;
commit;
