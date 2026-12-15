-- ============================================================================
-- Social 1.0.2: "Recommend" and "Rate this" between friends.  LAB ONLY so far.
--
-- One table, two kinds:
--   reco  "Sam recommended Blonde"            -> recipient rates it -> done
--   rate  "Sam wants your verdict on Blonde"  -> recipient sends a score -> done
--                                                 or declines (silent to Sam)
--
-- FRIENDS = MUTUAL FOLLOWS, the same rule the `ratings` "friends" visibility
-- policy already uses. Only friends can ask each other anything, which is the
-- main anti-spam rule: a stranger cannot reach your inbox through this table.
--
-- NO FREE TEXT. Direct messages were removed on 2026-10-15 for child safety
-- (20261016100000_stop_dms_and_birth_year.sql). A free-text note riding on a
-- recommendation would be a DM by another name, delivered to a lock screen,
-- so the optional note is one of a fixed set of keys the client prints.
--
-- NO ARTWORK STORED. `item` keeps id + names only; the client resolves the
-- sleeve through its own catalogue/Rights layer (no Deezer image under Rights,
-- no Apple sleeve in a link preview). A bare-number id is Deezer, `am<digits>`
-- is Apple; matching falls back to the folded name|artist key (`item_key`).
--
-- Writes only through the security-definer RPCs below. They insert the
-- notifications themselves, so guard_client_notification (security invoker,
-- returns early for definer callers) is NOT in the path: every check it would
-- make (self, blocks, hourly cap, abusive text) is repeated here.
--
-- Idempotent. Rollback: supabase/rollback/20261210120000_social_asks_rollback.sql
-- ============================================================================

begin;
set local lock_timeout = '5s';

create table if not exists public.social_asks (
  id            uuid        primary key default gen_random_uuid(),
  kind          text        not null check (kind in ('reco', 'rate')),
  sender_id     uuid        not null references auth.users(id) on delete cascade,
  recipient_id  uuid        not null references auth.users(id) on delete cascade,
  item_kind     text        not null check (item_kind in ('album', 'song')),
  item_key      text        not null,
  item          jsonb       not null,
  note          text        check (note is null or note in ('love', 'you', 'loud', 'trust', 'night', 'verdict')),
  status        text        not null default 'pending' check (status in ('pending', 'done', 'declined')),
  score         integer     check (score is null or (score between 0 and 100)),
  created_at    timestamptz not null default now(),
  answered_at   timestamptz,
  constraint social_asks_not_self check (sender_id <> recipient_id)
);

-- One live ask per pair, kind and record. The 30-day re-ask rule (below) is in
-- social_send, because it has to look at finished rows too.
create unique index if not exists social_asks_one_pending
  on public.social_asks (sender_id, recipient_id, kind, item_kind, item_key) where status = 'pending';
create index if not exists social_asks_recipient_idx on public.social_asks (recipient_id, created_at desc);
create index if not exists social_asks_sender_idx    on public.social_asks (sender_id, created_at desc);

alter table public.social_asks enable row level security;

-- The RECIPIENT reads their own asks directly. The sender reads through
-- social_sent(), which never reveals a decline. No insert/update/delete
-- policy: every write goes through the functions below.
drop policy if exists "social asks: the two people" on public.social_asks;
drop policy if exists "social asks: recipient reads" on public.social_asks;
create policy "social asks: recipient reads" on public.social_asks
  for select using (auth.uid() = recipient_id);

revoke insert, update, delete on public.social_asks from anon, authenticated;
grant select on public.social_asks to authenticated;

-- ------------------------------------------------------------------ friends
create or replace function public.social_are_friends(p_a uuid, p_b uuid)
returns boolean language sql stable security definer
set search_path = public, pg_temp as $$
  select exists (select 1 from public.follows where follower_id = p_a and following_id = p_b)
     and exists (select 1 from public.follows where follower_id = p_b and following_id = p_a)
$$;
revoke all on function public.social_are_friends(uuid, uuid) from public, anon, authenticated;

-- My friends (mutual follows, blocks removed), most recently asked first, so
-- the picker can show "recent" without a second round trip.
create or replace function public.social_friends()
returns jsonb language sql stable security definer
set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'username', p.username, 'avatar_url', coalesce(p.avatar_url, ''),
           'last_asked', la.t) order by la.t desc nulls last, lower(p.username)), '[]'::jsonb)
    from public.follows a
    join public.follows b on b.follower_id = a.following_id and b.following_id = a.follower_id
    join public.profiles p on p.id = a.following_id
    left join lateral (select max(s.created_at) t from public.social_asks s
                        where s.sender_id = auth.uid() and s.recipient_id = p.id) la on true
   where a.follower_id = auth.uid()
     and p.username is not null
     and not exists (select 1 from public.blocks k
                      where (k.blocker_id = auth.uid() and k.blocked_id = p.id)
                         or (k.blocker_id = p.id and k.blocked_id = auth.uid()))
$$;
revoke all on function public.social_friends() from public, anon;
grant execute on function public.social_friends() to authenticated;

-- ------------------------------------------------------------------ send
-- Returns {sent:[uuid], skipped:{uuid:reason}}. Reasons: not_friends, blocked,
-- already (a live ask, or one in the last 30 days), cap.
create or replace function public.social_send(
  p_kind text, p_to uuid[], p_item jsonb, p_note text default null
) returns jsonb
language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me     uuid := auth.uid();
  v_ik     text := coalesce(p_item ->> 'kind', 'album');
  v_id     text := left(btrim(coalesce(p_item ->> 'id', '')), 64);
  v_name   text := left(btrim(coalesce(p_item ->> 'name', '')), 160);
  v_artist text := left(btrim(coalesce(p_item ->> 'artist', '')), 160);
  v_album  text := left(btrim(coalesce(p_item ->> 'album', '')), 160);
  v_alid   text := left(btrim(coalesce(p_item ->> 'album_id', '')), 64);
  v_key    text;
  v_item   jsonb;
  v_prof   record;
  v_to     uuid;
  v_hour   int;
  v_day    int;
  v_sent   uuid[] := '{}';
  v_skip   jsonb := '{}'::jsonb;
  v_ask    uuid;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('reco', 'rate') then raise exception 'unknown kind'; end if;
  if v_ik not in ('album', 'song') then raise exception 'unknown item kind'; end if;
  if v_name = '' then raise exception 'item needs a name'; end if;
  if p_note is not null and p_note not in ('love', 'you', 'loud', 'trust', 'night', 'verdict') then
    raise exception 'unknown note';
  end if;
  if p_to is null or cardinality(p_to) = 0 then raise exception 'nobody to send to'; end if;
  if cardinality(p_to) > 20 then raise exception 'too many people at once'; end if;
  if public.is_abusive_text(v_name) or public.is_abusive_text(v_artist) then raise exception 'abusive text'; end if;

  v_key := coalesce(public.suggestion_key(v_name), '') || '|' || coalesce(public.suggestion_key(v_artist), '');
  v_item := jsonb_build_object('kind', v_ik, 'id', v_id, 'name', v_name, 'artist', v_artist)
         || case when v_ik = 'song' then jsonb_build_object('album', v_album, 'album_id', v_alid) else '{}'::jsonb end;

  -- One sender at a time, so two taps cannot both pass the caps below.
  perform pg_advisory_xact_lock(hashtextextended('social_send:' || v_me::text, 0));
  select count(*) into v_hour from public.social_asks where sender_id = v_me and created_at > now() - interval '1 hour';
  select count(*) into v_day  from public.social_asks where sender_id = v_me and created_at > now() - interval '1 day';

  select username, coalesce(avatar_url, '') avatar_url into v_prof from public.profiles where id = v_me;

  foreach v_to in array p_to loop
    if v_to is null or v_to = v_me then continue; end if;
    if v_to = any (v_sent) or v_skip ? v_to::text then continue; end if;
    if not public.can_message(v_to) then v_skip := v_skip || jsonb_build_object(v_to::text, 'blocked'); continue; end if;
    if not public.social_are_friends(v_me, v_to) then v_skip := v_skip || jsonb_build_object(v_to::text, 'not_friends'); continue; end if;
    if v_hour >= 30 or v_day >= 120 then v_skip := v_skip || jsonb_build_object(v_to::text, 'cap'); continue; end if;
    if exists (select 1 from public.social_asks
                where sender_id = v_me and recipient_id = v_to and kind = p_kind and item_kind = v_ik and item_key = v_key
                  and (status = 'pending' or created_at > now() - interval '30 days')) then
      v_skip := v_skip || jsonb_build_object(v_to::text, 'already'); continue;
    end if;
    -- The shared notifications cap (60 an hour per actor) still applies.
    if (select count(*) from public.notifications where actor_id = v_me and created_at > now() - interval '1 hour') >= 60 then
      v_skip := v_skip || jsonb_build_object(v_to::text, 'cap'); continue;
    end if;

    insert into public.social_asks (kind, sender_id, recipient_id, item_kind, item_key, item, note)
    values (p_kind, v_me, v_to, v_ik, v_key, v_item, p_note)
    returning id into v_ask;

    -- A recommendation rides the existing 'suggestion' type, so a client one
    -- build behind still prints "Sam recommended the album Blonde".
    insert into public.notifications (user_id, actor_id, type, data)
    values (v_to, v_me, case when p_kind = 'reco' then 'suggestion' else 'rate_ask' end,
            jsonb_build_object('username', coalesce(v_prof.username, 'someone'), 'avatar_url', coalesce(v_prof.avatar_url, ''),
                               'kind', v_ik, 'item', v_item, 'ask_id', v_ask, 'note', p_note));

    v_sent := v_sent || v_to;
    v_hour := v_hour + 1; v_day := v_day + 1;
  end loop;

  return jsonb_build_object('sent', to_jsonb(v_sent), 'skipped', v_skip);
end $$;
revoke all on function public.social_send(text, uuid[], jsonb, text) from public, anon;
grant execute on function public.social_send(text, uuid[], jsonb, text) to authenticated;

-- ------------------------------------------------------------------ answer
-- The recipient sends their score (0-100 for an album, 0-10 for a song). For a
-- 'rate' ask this is the verdict; for a 'reco' it is "I rated what you sent".
-- Either way the sender is told once. Already answered: returns the stored row.
create or replace function public.social_answer(p_id uuid, p_score integer)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me  uuid := auth.uid();
  a     public.social_asks;
  v_prof record;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into a from public.social_asks where id = p_id for update;
  if a.id is null or a.recipient_id <> v_me then raise exception 'no such request'; end if;
  if a.status <> 'pending' then return jsonb_build_object('ok', false, 'reason', a.status, 'score', a.score); end if;
  if p_score is null or p_score < 0 or p_score > (case when a.item_kind = 'song' then 10 else 100 end) then
    raise exception 'score out of range';
  end if;
  update public.social_asks set status = 'done', score = p_score, answered_at = now() where id = p_id;
  -- Told only while they can still reach each other (no block since).
  if public.can_message(a.sender_id) then
    select username, coalesce(avatar_url, '') avatar_url into v_prof from public.profiles where id = v_me;
    insert into public.notifications (user_id, actor_id, type, data)
    values (a.sender_id, v_me, 'rate_done',
            jsonb_build_object('username', coalesce(v_prof.username, 'someone'), 'avatar_url', coalesce(v_prof.avatar_url, ''),
                               'kind', a.item_kind, 'item', a.item, 'ask_id', a.id, 'ask_kind', a.kind, 'score', p_score));
  end if;
  return jsonb_build_object('ok', true, 'reason', 'done', 'score', p_score);
end $$;
revoke all on function public.social_answer(uuid, integer) from public, anon;
grant execute on function public.social_answer(uuid, integer) to authenticated;

-- ------------------------------------------------------------------ decline
-- Silent: the sender keeps seeing "waiting" until it ages out (30 days), so a
-- decline is never a notification and never a hurt feeling.
create or replace function public.social_decline(p_id uuid)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  update public.social_asks set status = 'declined', answered_at = now()
   where id = p_id and recipient_id = auth.uid() and status = 'pending';
  return jsonb_build_object('ok', found);
end $$;
revoke all on function public.social_decline(uuid) from public, anon;
grant execute on function public.social_decline(uuid) to authenticated;

-- The sender's view must never learn a decline: a column-level answer would be
-- one RLS read away, so the sender reads through this instead of the table.
create or replace function public.social_sent()
returns jsonb language sql stable security definer
set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'kind', s.kind, 'item', s.item, 'note', s.note,
           'status', case when s.status = 'declined' then 'pending' else s.status end,
           'score', case when s.status = 'done' then s.score end,
           'created_at', s.created_at, 'answered_at', case when s.status = 'done' then s.answered_at end,
           'to', jsonb_build_object('id', p.id, 'username', p.username, 'avatar_url', coalesce(p.avatar_url, '')))
           order by s.created_at desc), '[]'::jsonb)
    from (select * from public.social_asks where sender_id = auth.uid() order by created_at desc limit 100) s
    join public.profiles p on p.id = s.recipient_id
$$;
revoke all on function public.social_sent() from public, anon;
grant execute on function public.social_sent() to authenticated;

-- ------------------------------------------------------------------ delete_my_data
-- Live Lab body (read 2026-12-10) with social_asks added on both sides.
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
    ['social_asks','sender_id'], ['social_asks','recipient_id']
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

-- ------------------------------------------------------------------ retention
-- Unanswered asks go after 90 days, answered ones after 13 months (the same
-- horizon as analytics).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_retention_social_asks';
    perform cron.schedule('vinall_retention_social_asks', '41 3 * * *',
      $q$delete from public.social_asks where (status <> 'done' and created_at < now() - interval '90 days') or created_at < now() - interval '13 months'$q$);
  end if;
end $$;

-- ------------------------------------------------------------------ checks
do $$
begin
  if (select prosecdef from pg_proc where oid = 'public.guard_client_notification()'::regprocedure) then
    raise exception 'guard_client_notification must stay security invoker';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'social_asks' and cmd <> 'SELECT') then
    raise exception 'social_asks must have no write policy';
  end if;
end $$;

commit;
