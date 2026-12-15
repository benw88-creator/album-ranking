-- Native push (APNs), notification preferences and three server-side
-- notification types. 1.0.2, Native/Notifications session. Idempotent.
--
-- 1. push_devices: one row per iPhone that allowed notifications. Same rule as
--    push_subscriptions (20261004100000_push.sql): the token is the identity
--    and belongs to whoever registered it most recently, so a phone handed
--    from one account to another never gets the first account's pushes. No
--    write policy: push_device_register()/push_device_forget() are the only
--    way in. `env` is the APNs gateway the token belongs to (a development
--    build's token is BadDeviceToken on production and the reverse); `tz` is
--    the device's IANA zone, for quiet hours.
-- 2. notify_prefs: the categories somebody switched off, and quiet hours.
--    Missing row = everything on, quiet 22:00-08:00. Safety notices
--    (report_update, content_removed) are not switchable.
-- 3. push_fanout() also wakes /api/push for device rows. The URL is read from
--    the live function, so Lab keeps calling Lab and production production.
-- 4. score_beaten (game_bests), reach_paid (referral_redemptions) and badge
--    (Top Critic, 20261212190000) are inserted only by definer code, never by
--    a client: guard_client_notification's client whitelist is unchanged.
-- 5. delete_my_data() deletes the two new tables (and push_subscriptions).

-- ---------------------------------------------------------------- 1. devices
create table if not exists public.push_devices (
  token      text primary key check (token ~ '^[0-9a-f]{64,200}$'),
  user_id    uuid not null references auth.users(id) on delete cascade,
  platform   text not null default 'ios' check (platform in ('ios')),
  env        text not null check (env in ('sandbox', 'production')),
  bundle     text not null check (bundle in ('xyz.wildcrate.vinall', 'xyz.wildcrate.vinall.lab')),
  tz         text not null default 'Europe/London',
  created_at timestamptz not null default now(),
  seen_at    timestamptz not null default now()
);
create index if not exists push_devices_user_idx on public.push_devices (user_id);
alter table public.push_devices enable row level security;
drop policy if exists push_devices_read_own on public.push_devices;
create policy push_devices_read_own on public.push_devices for select using ((select auth.uid()) = user_id);
revoke insert, update, delete on public.push_devices from anon, authenticated;

create or replace function public.push_device_register(p_token text, p_env text, p_bundle text, p_tz text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare v_tz text := coalesce(nullif(p_tz, ''), 'Europe/London');
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  p_token := lower(coalesce(p_token, ''));
  if p_token !~ '^[0-9a-f]{64,200}$' then raise exception 'bad token'; end if;
  if p_env not in ('sandbox', 'production') then raise exception 'bad env'; end if;
  if p_bundle not in ('xyz.wildcrate.vinall', 'xyz.wildcrate.vinall.lab') then raise exception 'bad bundle'; end if;
  if length(v_tz) > 64 or not exists (select 1 from pg_timezone_names where name = v_tz) then v_tz := 'Europe/London'; end if;
  insert into public.push_devices (token, user_id, env, bundle, tz)
  values (p_token, auth.uid(), p_env, p_bundle, v_tz)
  on conflict (token) do update
    set user_id = excluded.user_id, env = excluded.env, bundle = excluded.bundle, tz = excluded.tz,
        seen_at = now(),
        created_at = case when public.push_devices.user_id = excluded.user_id then public.push_devices.created_at else now() end;
  -- A person has a handful of phones, not hundreds: keep the ten most recent.
  delete from public.push_devices d where d.user_id = auth.uid() and d.token in (
    select token from public.push_devices where user_id = auth.uid() order by seen_at desc offset 10);
end $$;

create or replace function public.push_device_forget(p_token text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  delete from public.push_devices where token = lower(coalesce(p_token, '')) and user_id = auth.uid();
end $$;

revoke all on function public.push_device_register(text, text, text, text) from public, anon;
revoke all on function public.push_device_forget(text) from public, anon;
grant execute on function public.push_device_register(text, text, text, text) to authenticated;
grant execute on function public.push_device_forget(text) to authenticated;

-- ---------------------------------------------------------------- 2. prefs
create table if not exists public.notify_prefs (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  off        text[] not null default '{}' check (cardinality(off) <= 16),
  quiet_on   boolean not null default true,
  quiet_from smallint not null default 22 check (quiet_from between 0 and 23),
  quiet_to   smallint not null default 8 check (quiet_to between 0 and 23),
  updated_at timestamptz not null default now()
);
alter table public.notify_prefs enable row level security;
drop policy if exists notify_prefs_own_read on public.notify_prefs;
drop policy if exists notify_prefs_own_insert on public.notify_prefs;
drop policy if exists notify_prefs_own_update on public.notify_prefs;
create policy notify_prefs_own_read on public.notify_prefs for select using ((select auth.uid()) = user_id);
create policy notify_prefs_own_insert on public.notify_prefs for insert with check ((select auth.uid()) = user_id);
create policy notify_prefs_own_update on public.notify_prefs for update using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
grant select, insert, update on public.notify_prefs to authenticated;

-- ---------------------------------------------------------------- 3. fanout
do $$
declare v_url text;
begin
  select substring(pg_get_functiondef(p.oid) from 'https://[A-Za-z0-9.\-]+/api/push')
    into v_url from pg_proc p where p.proname = 'push_fanout' and p.pronamespace = 'public'::regnamespace;
  v_url := coalesce(v_url, 'https://www.vinall.xyz/api/push');
  execute format($f$
create or replace function public.push_fanout() returns trigger
language plpgsql security definer set search_path = public, extensions as $b$
declare
  v_to uuid := (to_jsonb(new) ->> case when tg_table_name = 'messages' then 'recipient_id' else 'user_id' end)::uuid;
begin
  -- Nobody to tell: no HTTP call at all.
  if v_to is null or not (exists (select 1 from public.push_subscriptions where user_id = v_to)
                          or exists (select 1 from public.push_devices where user_id = v_to)) then
    return new;
  end if;
  begin
    perform net.http_post(
      url := %L,
      body := jsonb_build_object('table', tg_table_name, 'id', new.id::text),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  exception when others then
    null;  -- the row matters more than its push
  end;
  return new;
end $b$;
$f$, v_url);
end $$;

-- ---------------------------------------------------------------- 4a. score_beaten
-- Somebody you follow just passed your best on a board you both play. One a
-- game a day per person and three a day in all: a rival's evening of runs is
-- one notification, not twenty. Blocks either way are respected. Never fails
-- the score it rides on.
create or replace function public.notify_score_beaten() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old int := case when tg_op = 'UPDATE' then old.score else -1 end;
  v_name text;
  r record;
begin
  if new.score <= v_old or new.score <= 0 then return new; end if;
  begin
    select username into v_name from public.profiles where id = new.user_id;
    for r in
      select b.user_id, b.score
        from public.game_bests b
        join public.follows f on f.follower_id = b.user_id and f.following_id = new.user_id
       where b.game = new.game and b.mode = new.mode and b.artist_key = new.artist_key and b.day = new.day
         and b.user_id <> new.user_id
         and b.score > 0 and b.score >= v_old and b.score < new.score
         and not exists (select 1 from public.blocks k
                          where (k.blocker_id = b.user_id and k.blocked_id = new.user_id)
                             or (k.blocker_id = new.user_id and k.blocked_id = b.user_id))
       order by b.score desc
       limit 20
    loop
      if exists (select 1 from public.notifications n
                  where n.user_id = r.user_id and n.type = 'score_beaten'
                    and n.created_at > now() - interval '20 hours' and n.data ->> 'game' = new.game) then
        continue;
      end if;
      if (select count(*) from public.notifications n
           where n.user_id = r.user_id and n.type = 'score_beaten' and n.created_at > now() - interval '24 hours') >= 3 then
        continue;
      end if;
      insert into public.notifications (user_id, actor_id, type, data)
      values (r.user_id, new.user_id, 'score_beaten', jsonb_build_object(
        'username', coalesce(v_name, 'Someone'), 'game', new.game, 'mode', new.mode,
        'artist_key', new.artist_key, 'artist_label', coalesce(new.artist_label, ''),
        'day', new.day, 'score', new.score, 'yours', r.score));
    end loop;
  exception when others then
    null;  -- a leaderboard write is worth more than its notification
  end;
  return new;
end $$;
revoke all on function public.notify_score_beaten() from public, anon, authenticated;
drop trigger if exists notify_score_beaten_trg on public.game_bests;
create trigger notify_score_beaten_trg after insert or update of score on public.game_bests
  for each row execute function public.notify_score_beaten();

-- ---------------------------------------------------------------- 4b. reach_paid
-- A friend redeemed your Reach code and you were paid. Nobody is named: the
-- owner handed the code out, the redeemer did not agree to be announced.
create or replace function public.notify_reach_paid() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.owner_id is null or coalesce(new.owner_award, 0) <= 0 then return new; end if;
  begin
    insert into public.notifications (user_id, actor_id, type, data)
    values (new.owner_id, null, 'reach_paid', jsonb_build_object('award', new.owner_award));
  exception when others then null;
  end;
  return new;
end $$;
revoke all on function public.notify_reach_paid() from public, anon, authenticated;
do $$ begin
  if to_regclass('public.referral_redemptions') is not null then
    execute 'drop trigger if exists notify_reach_paid_trg on public.referral_redemptions';
    execute 'create trigger notify_reach_paid_trg after insert on public.referral_redemptions for each row execute function public.notify_reach_paid()';
  end if;
end $$;

-- ---------------------------------------------------------------- 5. deletion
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

-- ---------------------------------------------------------------- guards
do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'push_devices' and cmd <> 'SELECT') then
    raise exception 'push_devices must have no write policy: use push_device_register()/push_device_forget()';
  end if;
  if pg_get_functiondef('public.guard_client_notification()'::regprocedure) ~ 'score_beaten|reach_paid|''badge''' then
    raise exception 'server-only notification types must not be on the client whitelist';
  end if;
  if pg_get_functiondef('public.push_fanout()'::regprocedure) !~ 'push_devices' then
    raise exception 'push_fanout does not see push_devices';
  end if;
end $$;
