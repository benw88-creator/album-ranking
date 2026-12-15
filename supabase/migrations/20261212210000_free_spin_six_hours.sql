-- ============================================================================
-- Spin 1.0.2 (s/shop-1.02): free every six hours, never bought.
--
-- * No paid spin. wallet_spin charges nothing and refuses until six hours
--   after the last one, measured on the SERVER clock (now()). The device clock
--   only draws the countdown.
-- * spin_last_at / spin_last are pinned (pin_profile_economy), so a client
--   cannot clear its own cooldown or forge a result.
-- * Interrupted connections: the client sends a nonce; the result is stored in
--   spin_last with that nonce, and spin_status() hands it back, so a spin whose
--   answer was lost is landed on the prize actually awarded, never re-rolled.
-- * Pool: live cosmetics only. Banners (no Shop section in 1.0.2) and the
--   retired VHS theme leave the pool; owners keep them. Theme duplicates are
--   alias-aware (owning a retired theme = owning the theme it became).
-- * Expected value ~10.5k Discs per spin for a new account (cosmetics at shop
--   price), ~7.5k for an account that owns every pooled cosmetic (all Discs).
--   The DO block at the end refuses the migration outside 8k-13k.
--
-- Old signature wallet_spin() is dropped; wallet_spin(p_nonce text default
-- null) answers the same zero-argument RPC call, so Lab main's current client
-- keeps working (its 5,000 label is stale; the spin is free and rate-limited).
-- Idempotent. Rollback: supabase/rollback/20261212210000_free_spin_six_hours_rollback.sql
-- ============================================================================
begin;

alter table public.profiles add column if not exists spin_last_at timestamptz;
alter table public.profiles add column if not exists spin_last jsonb;

-- The look a theme key is drawn with (mirrors THEMES[k].alias in index.html).
create or replace function public.theme_look(p_key text)
returns text language sql immutable
set search_path = public, pg_temp as $$
  select case p_key
    when 'sundown' then 'soul' when 'citrus' then 'soul' when 'reel' then 'soul'
    when 'cassette' then 'canopy' when 'vhs' then 'canopy'
    when 'bone' then 'press' when 'frost' then 'bop'
    when 'neon' then 'velvet' when 'vapor' then 'velvet'
    when 'strobe' then 'classic'
    else p_key end;
$$;

-- pin_profile_economy as of 20261211140000, plus the two spin columns.
create or replace function public.pin_profile_economy()
returns trigger language plpgsql security invoker
set search_path = public, pg_temp as $$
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
end $$;

-- ------------------------------------------------------------------ the pool
-- Sum of weights 1000. For kind='picks' `amount` is a count of records.
-- For a cosmetic `amount` is unused (a duplicate pays half its shop price).
-- For 'tag' `amount` is what a spin pays once every shop tag is owned.
delete from public.spin_items;
insert into public.spin_items (key, kind, label, amount, ref, weight, tier) values
  ('c_discs',   'discs', '3,000 Discs',      3000, null,      450, 'common'),
  ('r_discs',   'discs', '6,000 Discs',      6000, null,      150, 'rare'),
  ('fr_sleeve', 'frame', 'Card Sleeve',     17500, 'sleeve',   65, 'rare'),
  ('t_canopy',  'theme', 'Jade',            18000, 'canopy',   65, 'rare'),
  ('e_discs',   'discs', '12,000 Discs',    12000, null,       90, 'epic'),
  ('fl_foil',   'flair', 'Gold Foil',       22500, 'foil',     40, 'epic'),
  ('fr_groove', 'frame', 'Groove',          22500, 'groove',   40, 'epic'),
  ('l_discs',   'discs', '30,000 Discs',    30000, null,       35, 'legendary'),
  ('t_bop',     'theme', 'Midnight',        25000, 'bop',      25, 'legendary'),
  ('picks1',    'picks', '1 album, free',       1, null,       25, 'legendary'),
  ('tag',       'tag',   'Producer tag',    50000, null,        8, 'mythic'),
  ('m_discs',   'discs', '100,000 Discs',  100000, null,        4, 'mythic'),
  ('picks3',    'picks', '3 albums, free',      3, null,        3, 'mythic');

-- ------------------------------------------------------------------ the spin
drop function if exists public.wallet_spin();

create or replace function public.wallet_spin(p_nonce text default null)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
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
end $$;

revoke all on function public.wallet_spin(text) from public, anon;
grant execute on function public.wallet_spin(text) to authenticated;

-- Kept (Native reminders and older clients call it): true when a spin is ready.
create or replace function public.spin_free_available()
returns boolean
language sql security definer stable
set search_path = public, pg_temp
as $$
  select coalesce(
    (select spin_last_at is null or spin_last_at + interval '6 hours' <= now()
       from public.profiles where id = auth.uid()),
    false);
$$;
revoke all on function public.spin_free_available() from public, anon;
grant execute on function public.spin_free_available() to authenticated;

-- Everything the Spin card draws: ready or when, the server's clock (so the
-- countdown is an offset, not the device clock) and the last result.
create or replace function public.spin_status()
returns jsonb
language sql security definer stable
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'available', p.spin_last_at is null or p.spin_last_at + interval '6 hours' <= now(),
    'next_at', case when p.spin_last_at is null then null else p.spin_last_at + interval '6 hours' end,
    'server_now', now(),
    'every_s', 21600,
    'last', p.spin_last)
  from public.profiles p where p.id = auth.uid();
$$;
revoke all on function public.spin_status() from public, anon;
grant execute on function public.spin_status() to authenticated;

-- ------------------------------------------------------------------ guards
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
  -- New account: Discs + cosmetics at shop price (+ average tag). Picks unvalued.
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
