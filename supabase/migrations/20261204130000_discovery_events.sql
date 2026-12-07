-- UNUSED by 1.01. The discovery graph was removed (see docs/handover/FORYOU-1.01.md); fy_events is empty and nothing writes to it.
-- Kept only because Lab history records this version as applied (removing the file orphans it for `db push`).
-- NEVER apply to production. Do not restore the old rollback: it rewrote delete_my_data() without streak_goals.
-- Discovery shadow evaluation (Lab, 2026-12-04). OPT-IN and ADULT-ONLY: the client writes here only when the person
-- has switched on "Help test discovery" and their age band is 'adult'; the policy re-checks the band server side.
-- Keys and numbers only: no artist names, no artwork, no clip urls. Own rows only, 90-day retention, 3000 rows/day.
-- Idempotent. Rollback: supabase/rollback/20261204130000_discovery_events_rollback.sql

create table if not exists public.fy_events (
  id         bigint generated always as identity primary key,
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  ts         timestamptz not null default now(),
  session    text,
  kind       text not null check (kind in ('impression','hit','miss','skip','neutral','nope')),
  artist_key text not null check (length(artist_key) <= 80),
  lane       text check (lane is null or length(lane) <= 80),
  policy     text not null check (policy in ('v1','disco','disco-explore')),
  rank       int,
  score      real,
  rating     smallint check (rating is null or rating between 0 and 10)
);
create index if not exists fy_events_user_ts on public.fy_events (user_id, ts desc);

alter table public.fy_events enable row level security;
drop policy if exists "fy_events read own"   on public.fy_events;
drop policy if exists "fy_events insert own" on public.fy_events;
drop policy if exists "fy_events delete own" on public.fy_events;
create policy "fy_events read own"   on public.fy_events for select using (user_id = auth.uid());
create policy "fy_events insert own" on public.fy_events for insert
  with check (user_id = auth.uid() and coalesce(auth.jwt() -> 'user_metadata' ->> 'age_band', '') = 'adult');
create policy "fy_events delete own" on public.fy_events for delete using (user_id = auth.uid());
-- no update policy: events are append-only

create or replace function public.fy_events_cap() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if (select count(*) from public.fy_events where user_id = new.user_id and ts > now() - interval '1 day') >= 3000 then
    return null;   -- over the daily cap: drop quietly, never error the client
  end if;
  return new;
end $$;
drop trigger if exists fy_events_cap on public.fy_events;
create trigger fy_events_cap before insert on public.fy_events for each row execute function public.fy_events_cap();

create extension if not exists pg_cron;
select cron.schedule('vinall_retention_fy_events', '29 3 * * *',
  $$delete from public.fy_events where ts < now() - interval '90 days'$$);

-- Account deletion: the hand-written list gains the new table in the same migration.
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
    ['fy_events','user_id']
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
