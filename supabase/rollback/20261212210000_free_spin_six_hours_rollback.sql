-- Rollback for 20261212210000_free_spin_six_hours.sql: the 1.0.1 Draw
-- (5,000 a spin, one free spin a UTC day, 20260921 pool), as live on Lab before
-- (20260925 wallet_spin with 'level' removed by 20261211130000).
-- Non-destructive: spin_last_at / spin_last / theme_look() stay, unread.
-- Apply only after a dump.
begin;

drop function if exists public.spin_status();
drop function if exists public.wallet_spin(text);

create or replace function public.wallet_spin()
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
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
    'lifetime_xp', p.lifetime_xp);
end $$;

revoke all on function public.wallet_spin() from public, anon;
grant execute on function public.wallet_spin() to authenticated;

create or replace function public.spin_free_available()
returns boolean
language sql security definer stable
set search_path = public, pg_temp
as $$
  select coalesce(
    (select spin_free_date is distinct from (now() at time zone 'utc')::date
       from public.profiles where id = auth.uid()),
    false);
$$;

revoke all on function public.spin_free_available() from public, anon;
grant execute on function public.spin_free_available() to authenticated;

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


delete from public.spin_items;

insert into public.spin_items (key, kind, label, amount, ref, weight, tier) values
  -- Common — 300/1000 — 1,000 Discs. ONE row where there were two: they were
  -- 750 and 1,500, and at a single tier value two rows with the same label and
  -- the same payout are the same row written twice.
  ('c_discs',    'discs', '1,000 Discs',     1000,   null,      300, 'common'),
  -- Rare — 250/1000 — 1,750 Discs, and a duplicate pays the same
  ('r_discs',    'discs', '1,750 Discs',     1750,   null,      120, 'rare'),
  ('b_mono',     'banner','Mono Fade',       1750,   'mono',     65, 'rare'),
  ('fr_sleeve',  'frame', 'Card Sleeve',     1750,   'sleeve',   65, 'rare'),
  -- Epic — 200/1000 — 3,500 Discs
  ('e_discs',    'discs', '3,500 Discs',     3500,   null,      100, 'epic'),
  ('b_dusk',     'banner','Dusk',            3500,   'dusk',     50, 'epic'),
  ('fl_foil',    'flair', 'Gold Foil',       3500,   'foil',     50, 'epic'),
  -- Legendary — 150/1000 — 10,000 Discs
  ('t_vhs',      'theme', 'VHS Tracking',   10000,   'vhs',      45, 'legendary'),
  ('b_static',   'banner','Static',         10000,   'static',   40, 'legendary'),
  ('l_discs',    'discs', '10,000 Discs',   10000,   null,       40, 'legendary'),
  ('picks1',     'picks', '1 album, free',      1,   null,       25, 'legendary'),
  -- Mythic — 100/1000. Untouched, and the comment above says why.
  ('tag',        'tag',   'Producer tag',    1000,   null,       60, 'mythic'),
  ('picks3',     'picks', '3 albums, free',     3,   null,       37, 'mythic'),
  ('m_discs',    'discs', '100,000 Discs', 100000,   null,        3, 'mythic')
on conflict (key) do update set
  kind = excluded.kind, label = excluded.label, amount = excluded.amount,
  ref = excluded.ref, weight = excluded.weight, tier = excluded.tier;

commit;
