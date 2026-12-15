-- 1.0.2 security audit (2026-12-15). LAB ONLY until the owner approves prod.
-- Idempotent. Check: scripts/sql-checks/security-audit.sql (rolled back).
-- Rollback: supabase/rollback/20261215120000_security_audit_rollback.sql.
--
-- 1. Client-written notifications carried free text to any user's lock screen:
--    guard_client_notification filtered data.item only, and api/push.js also read
--    data.album, data.score and an image url. The guard now rebuilds data per type
--    from an allow-list (item fields length-limited, art only from the catalogue
--    CDNs, scores numeric).
-- 2. wallet_award_game paid for retired games (drop, recall) and an unused key
--    (achievement): any signed-in client could call it for +7,800 Discs a day
--    without playing. Those keys now refuse; the live ones are unchanged.
-- 3. pro_mock_set (Lab Pro mock, Pro archived and off) let any signed-in user grant
--    themselves Pro. Revoked from clients.
-- 4. Stored XSS source: suggestions.art was unchecked and moments.art only checked
--    a prefix. Both now must be a catalogue CDN url with no quote or bracket
--    (the crate_feed_guard pattern). Existing Lab rows all pass (checked 2026-12-15).
-- 5. presence.user_id had no ON DELETE action and is not in delete_my_data, so a
--    row there would block account deletion. Now cascades (0 rows on Lab).

begin;

-- 1 ---------------------------------------------------------------------------
create or replace function public.guard_client_notification()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  f jsonb;
  d jsonb := coalesce(new.data, '{}'::jsonb);
  v_item jsonb;
  v_art text;
  v_out jsonb;
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.type not in ('follow', 'suggestion', 'groove_invite', 'review_like', 'rated_too') then
    raise exception 'notification type not allowed';
  end if;
  if not public.can_message(new.user_id) then return null; end if;   -- self or blocked: dropped silently
  f := coalesce(public.notification_guard_facts(new.actor_id, d ->> 'groove_id'), '{}'::jsonb);
  if (f ->> 'sent_last_hour')::int >= 60 then raise exception 'too many notifications'; end if;

  if jsonb_typeof(d -> 'item') = 'object' then
    v_art := coalesce(d #>> '{item,art}', '');
    if v_art !~ '^https://(cdn-images\.dzcdn\.net|e-cdns-images\.dzcdn\.net|i\.scdn\.co|is[0-9]+-ssl\.mzstatic\.com)/[^\s''"()\\<>]*$' then
      v_art := '';
    end if;
    v_item := jsonb_strip_nulls(jsonb_build_object(
      'id', left(d #>> '{item,id}', 64),
      'name', left(coalesce(d #>> '{item,name}', ''), 120),
      'artist', left(coalesce(d #>> '{item,artist}', ''), 120),
      'album', left(d #>> '{item,album}', 120),
      'album_id', left(d #>> '{item,album_id}', 64),
      'art', v_art));
    if public.is_abusive_text(v_item ->> 'name') or public.is_abusive_text(v_item ->> 'artist')
       or public.is_abusive_text(v_item ->> 'album') then
      raise exception 'abusive text';
    end if;
  end if;

  -- Only what each type renders; anything else a client sent is dropped.
  v_out := jsonb_build_object('username', coalesce(f ->> 'username', 'someone'),
                              'avatar_url', coalesce(f ->> 'avatar_url', ''));
  if new.type = 'suggestion' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'kind', case when d ->> 'kind' in ('album', 'song') then d ->> 'kind' else 'album' end,
      'item', v_item,
      'note', case when d ->> 'note' in ('love', 'you', 'loud', 'trust', 'night', 'verdict') then d ->> 'note' end));
  elsif new.type = 'groove_invite' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'groove_id', case when d ->> 'groove_id' ~ '^[0-9a-f-]{36}$' then d ->> 'groove_id' end,
      'groove_name', coalesce(f ->> 'groove_name', '')));
  elsif new.type = 'review_like' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object('item', v_item));
  elsif new.type = 'rated_too' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'item', v_item,
      'score', case when d ->> 'score' ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then (d ->> 'score')::numeric end,
      'yours', case when d ->> 'yours' ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then (d ->> 'yours')::numeric end));
  end if;
  new.data := v_out;
  return new;
end
$function$;

-- 2 ---------------------------------------------------------------------------
create or replace function public.wallet_award_game(p_game text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public', 'pg_temp'
as $function$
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

  -- 2026-12-15: drop (Daily Drop retired), recall (removed) and achievement
  -- (no caller) no longer pay. The amounts below are unchanged.
  case p_game
    when 'earworm'     then v_amt := 2000; v_cap := 3;
    when 'tournament'  then v_amt := 1600; v_cap := 2;
    when 'higherlower' then v_amt := 1600; v_cap := 3;
    when 'blitz'       then v_amt := 1600; v_cap := 3;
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
    'lifetime_xp', p.lifetime_xp
  );
end;
$function$;

-- 3 ---------------------------------------------------------------------------
do $$ begin
  if to_regprocedure('public.pro_mock_set(boolean, integer)') is not null then
    revoke execute on function public.pro_mock_set(boolean, integer) from public, anon, authenticated;
  end if;
end $$;

-- 4 ---------------------------------------------------------------------------
alter table public.suggestions drop constraint if exists suggestions_art_cdn;
alter table public.suggestions add constraint suggestions_art_cdn check (art is null or art ~
  '^https://(cdn-images\.dzcdn\.net|e-cdns-images\.dzcdn\.net|i\.scdn\.co|is[0-9]+-ssl\.mzstatic\.com)/[^\s''"()\\<>]*$');
alter table public.moments drop constraint if exists moments_art_check;
alter table public.moments add constraint moments_art_check check (art is null or art ~
  '^https://[a-z0-9-]+\.dzcdn\.net/[^\s''"()\\<>]*$');

-- 5 ---------------------------------------------------------------------------
do $$ begin
  if to_regclass('public.presence') is not null then
    alter table public.presence drop constraint if exists presence_user_id_fkey;
    alter table public.presence add constraint presence_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
end $$;

commit;
