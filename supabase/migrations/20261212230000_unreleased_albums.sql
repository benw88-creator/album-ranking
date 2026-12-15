-- Unreleased albums (1.0.2, Lab only so far). A shared, public catalogue of
-- albums nobody can stream yet: a title, an artist as text (plus the
-- catalogue's artist id when the app matched one), and tracks the creator adds
-- by hand. Ratings are ordinary album/song ratings keyed by these ids (ua-…,
-- ut-…), so ratings, crate_feed, reviews and comments need no change.
--
-- Additive and idempotent: new tables, new functions, a superset of the
-- reports kinds, admin_resolve and delete_my_data rebuilt from their live
-- definitions with one branch / one statement added. Installed builds that do
-- not know these objects never read them.
--
-- Mirrored pair: public.ua_fold() <-> CustomSong.fold() in assets/customsong.js.
begin;

create or replace function public.ua_fold(p text) returns text
language sql immutable parallel safe set search_path = ''
as $$
  select regexp_replace(
           regexp_replace(
             replace(lower(regexp_replace(normalize(coalesce(p, ''), NFD), '[̀-ͯ]', '', 'g')), '&', ' and '),
             '^the\s+', ''),
           '[^a-z0-9]+', '', 'g')
$$;
grant execute on function public.ua_fold(text) to anon, authenticated;

create table if not exists public.unreleased_albums (
  id         text primary key default ('ua-' || replace(gen_random_uuid()::text, '-', '')),
  title      text not null check (char_length(title) between 1 and 120),
  artist     text not null check (char_length(artist) between 1 and 120),
  artist_id  text not null default '' check (char_length(artist_id) <= 64),
  title_key  text not null check (title_key <> ''),
  artist_key text not null check (artist_key <> ''),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (artist_key, title_key)
);
create index if not exists unreleased_albums_recent on public.unreleased_albums (created_at desc) where removed_at is null;
create index if not exists unreleased_albums_creator on public.unreleased_albums (created_by, created_at desc);

create table if not exists public.unreleased_album_tracks (
  id         text primary key default ('ut-' || replace(gen_random_uuid()::text, '-', '')),
  album_id   text not null references public.unreleased_albums(id) on delete cascade,
  position   int  not null check (position between 1 and 60),
  title      text not null check (char_length(title) between 1 and 120),
  title_key  text not null check (title_key <> ''),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (album_id, title_key),
  unique (album_id, position)
);

-- Read and written only through the functions below.
alter table public.unreleased_albums enable row level security;
alter table public.unreleased_album_tracks enable row level security;
revoke all on public.unreleased_albums, public.unreleased_album_tracks from public, anon, authenticated;

-- One album with its tracks; mine = you created it (you may add tracks).
create or replace function public.unreleased_album_get(p_id text)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', a.id, 'title', a.title, 'artist', a.artist, 'artist_id', a.artist_id,
    'year', to_char(a.created_at, 'YYYY'),
    'mine', (auth.uid() is not null and a.created_by = auth.uid()),
    'tracks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'position', t.position) order by t.position)
                          from public.unreleased_album_tracks t where t.album_id = a.id and t.removed_at is null), '[]'::jsonb))
  from public.unreleased_albums a
  where a.id = p_id and a.removed_at is null
$$;

-- Search by title and/or artist (word prefixes, accents and punctuation folded).
create or replace function public.unreleased_album_search(p_query text)
returns table(id text, title text, artist text, artist_id text, year text, tracks int)
language sql stable security definer set search_path = ''
as $$
  with q as (select public.ua_fold(left(coalesce(p_query, ''), 160)) as k)
  select a.id, a.title, a.artist, a.artist_id, to_char(a.created_at, 'YYYY'),
         (select count(*)::int from public.unreleased_album_tracks t where t.album_id = a.id and t.removed_at is null)
  from public.unreleased_albums a cross join q
  where a.removed_at is null and length(q.k) >= 2
    and (strpos(a.title_key || a.artist_key, q.k) > 0 or strpos(a.artist_key || a.title_key, q.k) > 0)
  order by (a.title_key = q.k) desc, (strpos(a.title_key, q.k) = 1) desc, a.created_at desc
  limit 8
$$;

create or replace function public.ua_clean(p text) returns text
language sql immutable set search_path = ''
as $$ select trim(regexp_replace(normalize(coalesce(p, ''), NFKC), '[[:space:]]+', ' ', 'g')) $$;

create or replace function public.unreleased_album_create(p_title text, p_artist text, p_artist_id text default '')
returns table(id text, created boolean)
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_title text; v_artist text; v_tk text; v_ak text; v_id text; v_removed timestamptz;
begin
  if v_user is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;
  if length(coalesce(p_title, '')) > 500 or length(coalesce(p_artist, '')) > 500 then
    raise exception 'invalid_text' using errcode = '22023';
  end if;
  v_title := public.ua_clean(p_title); v_artist := public.ua_clean(p_artist);
  v_tk := public.ua_fold(v_title); v_ak := public.ua_fold(v_artist);
  if length(v_title) not between 1 and 120 or length(v_artist) not between 1 and 120
     or v_tk = '' or v_ak = '' or v_title ~ '[[:cntrl:]<>]' or v_artist ~ '[[:cntrl:]<>]' then
    raise exception 'invalid_text' using errcode = '22023';
  end if;
  if public.is_abusive_text(v_title) or public.is_abusive_text(v_artist) then
    raise exception 'not_allowed' using errcode = '22023';
  end if;
  -- One submitter at a time (quota), then the unique key settles races between accounts.
  perform pg_advisory_xact_lock(hashtextextended('unreleased-album:' || v_user::text, 0));
  select a.id, a.removed_at into v_id, v_removed from public.unreleased_albums a where a.artist_key = v_ak and a.title_key = v_tk;
  if v_id is not null then
    if v_removed is not null then raise exception 'album_unavailable' using errcode = '22023'; end if;
    return query select v_id, false; return;
  end if;
  if (select count(*) from public.unreleased_albums a where a.created_by = v_user and a.created_at >= now() - interval '1 day') >= 5 then
    raise exception 'submission_limit' using errcode = 'P0001';
  end if;
  insert into public.unreleased_albums as a (title, artist, artist_id, title_key, artist_key, created_by)
    values (v_title, v_artist, left(coalesce(nullif(trim(p_artist_id), ''), ''), 64), v_tk, v_ak, v_user)
    on conflict (artist_key, title_key) do nothing
    returning a.id into v_id;
  if v_id is not null then return query select v_id, true; return; end if;
  select a.id, a.removed_at into v_id, v_removed from public.unreleased_albums a where a.artist_key = v_ak and a.title_key = v_tk;
  if v_removed is not null then raise exception 'album_unavailable' using errcode = '22023'; end if;
  return query select v_id, false;
end
$$;

-- The creator adds tracks (one or several); a title already on the album is skipped. Returns the album.
create or replace function public.unreleased_album_add_tracks(p_album text, p_titles text[])
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_t text; v_k text; v_pos int; v_n int;
begin
  if v_user is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'sign_in_required' using errcode = '42501';
  end if;
  if coalesce(array_length(p_titles, 1), 0) not between 1 and 60 then raise exception 'invalid_text' using errcode = '22023'; end if;
  perform 1 from public.unreleased_albums a where a.id = p_album and a.removed_at is null and a.created_by = v_user for update;
  if not found then raise exception 'not_creator' using errcode = '42501'; end if;
  foreach v_t in array p_titles loop
    if length(coalesce(v_t, '')) > 500 then raise exception 'invalid_text' using errcode = '22023'; end if;
    v_t := public.ua_clean(v_t); v_k := public.ua_fold(v_t);
    if length(v_t) not between 1 and 120 or v_k = '' or v_t ~ '[[:cntrl:]<>]' then raise exception 'invalid_text' using errcode = '22023'; end if;
    if public.is_abusive_text(v_t) then raise exception 'not_allowed' using errcode = '22023'; end if;
    continue when exists (select 1 from public.unreleased_album_tracks t where t.album_id = p_album and t.title_key = v_k);
    select count(*) filter (where t.removed_at is null), coalesce(max(t.position), 0) + 1 into v_n, v_pos
      from public.unreleased_album_tracks t where t.album_id = p_album;
    if v_n >= 40 or v_pos > 60 then raise exception 'track_limit' using errcode = 'P0001'; end if;
    insert into public.unreleased_album_tracks (album_id, position, title, title_key, created_by)
      values (p_album, v_pos, v_t, v_k, v_user);
  end loop;
  return public.unreleased_album_get(p_album);
end
$$;

revoke all on function public.unreleased_album_get(text), public.unreleased_album_search(text),
  public.unreleased_album_create(text, text, text), public.unreleased_album_add_tracks(text, text[]), public.ua_clean(text) from public;
grant execute on function public.unreleased_album_get(text), public.unreleased_album_search(text) to anon, authenticated;
grant execute on function public.unreleased_album_create(text, text, text), public.unreleased_album_add_tracks(text, text[]) to authenticated;

-- Reports: a superset of the live kinds (Lab also has 'unreleased_song').
alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('user','lore','list','comment','groove','feed','moment','unreleased_song','unreleased_album'));

-- admin_resolve: the live definition plus the unreleased_album branch (soft remove; creator is the author).
create or replace function public.admin_resolve(p_kind text, p_target text, p_action text, p_note text default null)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare
  v_author uuid;
  v_removed int := 0;
  v_status text := case when p_action = 'dismiss' then 'dismissed' else 'actioned' end;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_action not in ('dismiss', 'remove', 'suspend', 'remove_suspend') then raise exception 'bad_action'; end if;
  select target_user_id into v_author from public.reports
   where target_kind = p_kind and target_id = p_target and target_user_id is not null limit 1;
  if p_kind = 'user' then v_author := coalesce(v_author, p_target::uuid); end if;
  if p_kind = 'unreleased_album' then
    v_author := coalesce(v_author, (select created_by from public.unreleased_albums where id = p_target));
  end if;

  if p_action in ('remove', 'remove_suspend') then
    if p_kind = 'feed' then delete from public.crate_feed where id::text = p_target;
    elsif p_kind = 'comment' and p_target like 'sc:%' then delete from public.song_comments where 'sc:' || id::text = p_target;
    elsif p_kind = 'comment' and p_target like 'fc:%' then delete from public.feed_comments where 'fc:' || id::text = p_target;
    elsif p_kind = 'moment' then delete from public.moments where id::text = p_target;
    elsif p_kind = 'list' then delete from public.lists where id::text = p_target;
    elsif p_kind = 'groove' then delete from public.grooves where id::text = p_target;
    elsif p_kind = 'lore' then update public.lore_answers set note = null where id::text = p_target;
    elsif p_kind = 'unreleased_song' then update public.unreleased_songs set removed_at = now() where id = p_target and removed_at is null;
    elsif p_kind = 'unreleased_album' then update public.unreleased_albums set removed_at = now() where id = p_target and removed_at is null;
    elsif p_kind = 'user' then
      -- A profile is not deleted by a moderator; what people can see of it is.
      update public.profiles set bio = '', avatar_url = '' where id = v_author;
    end if;
    get diagnostics v_removed = row_count;
  end if;

  if p_action in ('suspend', 'remove_suspend') and v_author is not null then
    if v_author = auth.uid() then raise exception 'cannot_suspend_self'; end if;
    update auth.users set banned_until = now() + interval '100 years' where id = v_author;
    delete from auth.sessions where user_id = v_author;
  end if;

  update public.reports set status = v_status, resolved_at = now(), resolved_by = auth.uid(), resolution = p_note
   where target_kind = p_kind and target_id = p_target and status = 'open';

  insert into public.notifications (user_id, actor_id, type, data)
  select distinct reporter_id, auth.uid(), 'report_update', jsonb_build_object('outcome', v_status, 'kind', p_kind)
    from public.reports where target_kind = p_kind and target_id = p_target and reporter_id <> auth.uid();
  if p_action in ('remove', 'remove_suspend') and v_author is not null and v_removed > 0 then
    insert into public.notifications (user_id, actor_id, type, data)
    values (v_author, auth.uid(), 'content_removed', jsonb_build_object('kind', p_kind, 'note', p_note));
  end if;
  return jsonb_build_object('ok', true, 'status', v_status, 'removed', v_removed);
end $function$;
revoke all on function public.admin_resolve(text, text, text, text) from public, anon;
grant execute on function public.admin_resolve(text, text, text, text) to authenticated;

-- delete_my_data: the live definition (20261212180000_native_push) plus the
-- unreleased catalogue anonymised, never deleted: other people rated those
-- records, so they stay, with no creator (nobody can add tracks after).
create or replace function public.delete_my_data() returns void
language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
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

commit;
