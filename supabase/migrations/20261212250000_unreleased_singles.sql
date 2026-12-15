-- Unreleased songs, public (1.0.2, Lab only so far). The song twin of
-- 20261212230000_unreleased_albums: a shared catalogue of songs nobody can
-- stream yet (title + artist as text, the catalogue's artist id when matched),
-- written only through unreleased_song_create, found by everyone through
-- unreleased_song_search (which also finds the tracks of unreleased albums).
-- Ratings stay ordinary song ratings keyed by these ids (us-...).
-- Named unreleased_singles: Lab already holds an unused archived
-- `unreleased_songs` table (lab-premium), never read by main.
--
-- Additive and idempotent. admin_resolve and delete_my_data are the live Lab
-- definitions with one branch / one statement added; the reports kinds are a
-- superset of the live list. Reuses public.ua_fold / public.ua_clean.
begin;

create table if not exists public.unreleased_singles (
  id         text primary key default ('us-' || replace(gen_random_uuid()::text, '-', '')),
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
create index if not exists unreleased_singles_creator on public.unreleased_singles (created_by, created_at desc);
alter table public.unreleased_singles enable row level security;
revoke all on public.unreleased_singles from public, anon, authenticated;

-- Songs by title and/or artist: standalone unreleased songs and the tracks of
-- unreleased albums (album_id set), word-folded like the albums search.
create or replace function public.unreleased_song_search(p_query text)
returns table(id text, title text, artist text, artist_id text, album_id text, album_title text)
language sql stable security definer set search_path = ''
as $$
  with q as (select public.ua_fold(left(coalesce(p_query, ''), 160)) as k)
  select x.id, x.title, x.artist, x.artist_id, x.album_id, x.album_title from (
    select s.id, s.title, s.artist, s.artist_id, null::text as album_id, null::text as album_title,
           s.title_key, s.artist_key, s.created_at
      from public.unreleased_singles s where s.removed_at is null
    union all
    select t.id, t.title, a.artist, a.artist_id, a.id, a.title, t.title_key, a.artist_key, t.created_at
      from public.unreleased_album_tracks t join public.unreleased_albums a on a.id = t.album_id
     where t.removed_at is null and a.removed_at is null
  ) x cross join q
  where length(q.k) >= 2
    and (strpos(x.title_key || x.artist_key, q.k) > 0 or strpos(x.artist_key || x.title_key, q.k) > 0)
  order by (x.title_key = q.k) desc, (strpos(x.title_key, q.k) = 1) desc, x.created_at desc
  limit 8
$$;

create or replace function public.unreleased_song_create(p_title text, p_artist text, p_artist_id text default '')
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
  perform pg_advisory_xact_lock(hashtextextended('unreleased-single:' || v_user::text, 0));
  select s.id, s.removed_at into v_id, v_removed from public.unreleased_singles s where s.artist_key = v_ak and s.title_key = v_tk;
  if v_id is not null then
    if v_removed is not null then raise exception 'song_unavailable' using errcode = '22023'; end if;
    return query select v_id, false; return;
  end if;
  if (select count(*) from public.unreleased_singles s where s.created_by = v_user and s.created_at >= now() - interval '1 day') >= 10 then
    raise exception 'submission_limit' using errcode = 'P0001';
  end if;
  insert into public.unreleased_singles as s (title, artist, artist_id, title_key, artist_key, created_by)
    values (v_title, v_artist, left(coalesce(nullif(trim(p_artist_id), ''), ''), 64), v_tk, v_ak, v_user)
    on conflict (artist_key, title_key) do nothing
    returning s.id into v_id;
  if v_id is not null then return query select v_id, true; return; end if;
  select s.id, s.removed_at into v_id, v_removed from public.unreleased_singles s where s.artist_key = v_ak and s.title_key = v_tk;
  if v_removed is not null then raise exception 'song_unavailable' using errcode = '22023'; end if;
  return query select v_id, false;
end
$$;

revoke all on function public.unreleased_song_search(text), public.unreleased_song_create(text, text, text) from public;
grant execute on function public.unreleased_song_search(text) to anon, authenticated;
grant execute on function public.unreleased_song_create(text, text, text) to authenticated;

-- Reports: a superset of the live kinds.
alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check
  check (target_kind in ('user','lore','list','comment','groove','feed','moment','unreleased_song','unreleased_album','unreleased_single'));

-- admin_resolve: the live definition plus the unreleased_single branch (soft remove; creator is the author).
CREATE OR REPLACE FUNCTION public.admin_resolve(p_kind text, p_target text, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
  if p_kind = 'unreleased_single' then
    v_author := coalesce(v_author, (select created_by from public.unreleased_singles where id = p_target));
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
    elsif p_kind = 'unreleased_single' then update public.unreleased_singles set removed_at = now() where id = p_target and removed_at is null;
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

-- delete_my_data: the live definition plus unreleased songs anonymised (others rated them).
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

commit;
