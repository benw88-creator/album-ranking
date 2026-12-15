-- ============================================================================
-- Reach v2: short codes, ten redemptions each, paid at once (Lab, 2026-12-11)
--
-- Owner decisions (2026-12-11), superseding 20260918100000's rules:
--   * codes are letter-digit-letter (C6A, Z2K); longer codes later, same table
--   * a user may redeem up to 10 DISTINCT people's codes
--   * each redemption pays 25,000 Discs to BOTH sides, at once, no activity gate
--   * a code owner is paid for at most 10 redemptions (the redeemer still is)
--
-- What stops this being a faucet, all enforced here and nowhere else:
--   * the client names a code, never an amount (guard below)
--   * one redemption per (redeemer, owner) pair: an owner's old 8-char code and
--     new 3-char code are the same person, so the key is the OWNER, not the code
--   * own code refused; 10-per-redeemer and 10-per-owner caps
--   * both profile rows locked (in id order, so two people redeeming each other
--     at the same moment cannot deadlock) before counting, inserting, paying
--   * WRONG codes are rate-limited per account: LNL is only 4,232 codes, so a
--     script would otherwise find ten strangers' codes in minutes. The instant
--     check spends the same allowance as redeeming.
--   * an owner deleting their account anonymises the row rather than deleting
--     it, so "redeem a burner, delete the burner" never frees a slot
--
-- Kept as they were: public.referrals (legacy history) and referral_settle (pays
-- any legacy row still waiting on its gates). A legacy referral counts as one of
-- the redeemer's ten and against the referrer's ten. profiles.referral_code is
-- left as it was; every code (old 8-char ones included) lives in referral_codes
-- and keeps working.
--
-- Idempotent. Rollback: supabase/rollback/20261211120000_referral_codes_v2_rollback.sql
-- ============================================================================
begin;

-- ---------------------------------------------------------------- tables
create table if not exists public.referral_codes (
  code       text primary key check (code ~ '^[A-Z0-9]{3,16}$'),
  user_id    uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists referral_codes_user_idx on public.referral_codes (user_id, created_at desc);

create table if not exists public.referral_redemptions (
  id             bigint generated always as identity primary key,
  redeemer_id    uuid references auth.users(id) on delete cascade,
  owner_id       uuid references auth.users(id) on delete set null,
  code           text not null,
  redeemed_at    timestamptz not null default now(),
  redeemer_award bigint not null,
  owner_award    bigint not null
);
create unique index if not exists referral_redemptions_pair_idx
  on public.referral_redemptions (redeemer_id, owner_id);
create index if not exists referral_redemptions_owner_idx on public.referral_redemptions (owner_id);

-- Wrong codes only. Kept an hour; the cron below sweeps older rows.
create table if not exists public.referral_misses (
  user_id uuid not null references auth.users(id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists referral_misses_user_idx on public.referral_misses (user_id, at);

alter table public.referral_codes       enable row level security;
alter table public.referral_redemptions enable row level security;
alter table public.referral_misses      enable row level security;
revoke insert, update, delete on public.referral_codes, public.referral_redemptions, public.referral_misses from anon, authenticated;

-- Your own codes and your own redemptions (either side). No write policies.
drop policy if exists "own referral codes" on public.referral_codes;
create policy "own referral codes" on public.referral_codes for select using (auth.uid() = user_id);
drop policy if exists "own referral redemptions" on public.referral_redemptions;
create policy "own referral redemptions" on public.referral_redemptions
  for select using (auth.uid() = redeemer_id or auth.uid() = owner_id);

-- Every legacy code keeps working.
insert into public.referral_codes (code, user_id)
select upper(referral_code), id from public.profiles
 where referral_code ~* '^[A-Z0-9]{3,16}$'
on conflict (code) do nothing;

-- ---------------------------------------------------------------- the numbers
-- Old keys kept for builds already installed (they read award, req_albums,
-- max_paid, new_days); req_albums 0 and a long new_days mean "no gate".
create or replace function public.referral_spec()
returns jsonb language sql immutable as $$
  select jsonb_build_object(
    'award',       25000,  -- each side, per redemption
    'max_redeem',  10,     -- distinct codes one account may redeem
    'max_paid',    10,     -- redemptions one code owner is paid for
    'miss_limit',  10,     -- wrong codes per account per hour
    'req_albums',  0,
    'new_days',    3650
  );
$$;
grant execute on function public.referral_spec() to anon, authenticated;

-- ---------------------------------------------------------------- allocation
-- Letter-digit-letter, then LDLD, LDLDL... when a length fills. No O/0, I/1, L:
-- a code is read off one phone and typed into another. Length 3 picks uniformly
-- from what is free (4,232 in all); longer lengths are sparse, so random tries.
create or replace function public.referral_alloc(p_user uuid)
returns text language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  L constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ';
  D constant text := '23456789';
  v_len int := 3;
  v_try text;
  v_got text;
  i int; k int;
begin
  while v_len <= 16 loop
    for k in 1 .. 12 loop
      if v_len = 3 then
        select x.c1 || y.c2 || z.c3 into v_try
          from unnest(string_to_array(L, null)) as x(c1),
               unnest(string_to_array(D, null)) as y(c2),
               unnest(string_to_array(L, null)) as z(c3)
         where not exists (select 1 from public.referral_codes rc where rc.code = x.c1 || y.c2 || z.c3)
         order by random() limit 1;
        exit when v_try is null;   -- length 3 is full
      else
        v_try := '';
        for i in 1 .. v_len loop
          v_try := v_try || case when i % 2 = 1
            then substr(L, 1 + floor(random() * length(L))::int, 1)
            else substr(D, 1 + floor(random() * length(D))::int, 1) end;
        end loop;
      end if;
      insert into public.referral_codes (code, user_id) values (v_try, p_user)
      on conflict (code) do nothing returning code into v_got;
      if v_got is not null then return v_got; end if;
    end loop;
    v_len := v_len + 1;
  end loop;
  raise exception 'Could not allocate a code';
end $$;
revoke all on function public.referral_alloc(uuid) from public, anon, authenticated;

-- Your code: the newest short one, allocated on first ask. Accounts holding
-- only a legacy 8-char code get a short one too; the old one still redeems.
create or replace function public.referral_my_code()
returns text language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); v_code text;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  perform 1 from public.profiles where id = v_me for update;  -- one allocation per user at a time
  select code into v_code from public.referral_codes
   where user_id = v_me and length(code) < 8
   order by created_at desc limit 1;
  return coalesce(v_code, public.referral_alloc(v_me));
end $$;
revoke all on function public.referral_my_code() from public, anon;
grant execute on function public.referral_my_code() to authenticated;

-- ---------------------------------------------------------------- shared checks
-- Returns the owner, or a reason. Counts a miss against the caller's hour.
create or replace function public.referral_resolve(p_me uuid, p_code text, out owner uuid, out reason text)
language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_spec jsonb := public.referral_spec();
  v_code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if length(v_code) < 3 or length(v_code) > 16 then reason := 'no_code'; return; end if;
  if (select count(*) from public.referral_misses
       where user_id = p_me and at > now() - interval '1 hour') >= (v_spec ->> 'miss_limit')::int then
    reason := 'slow_down'; return;
  end if;
  select user_id into owner from public.referral_codes where code = v_code;
  if owner is null then
    insert into public.referral_misses (user_id) values (p_me);
    reason := 'unknown_code'; return;
  end if;
  if owner = p_me then owner := null; reason := 'self'; return; end if;
  if exists (select 1 from public.referral_redemptions where redeemer_id = p_me and owner_id = owner)
     or exists (select 1 from public.referrals where referred_id = p_me and referrer_id = owner) then
    owner := null; reason := 'already'; return;
  end if;
end $$;
revoke all on function public.referral_resolve(uuid, text) from public, anon, authenticated;

create or replace function public.referral_used(p_me uuid)
returns int language sql stable security definer
set search_path = public, pg_temp as $$
  select (select count(*) from public.referral_redemptions where redeemer_id = p_me)::int
       + (select count(*) from public.referrals where referred_id = p_me)::int;
$$;
revoke all on function public.referral_used(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- instant check
-- What the box says while you type. Same allowance as redeeming; changes no
-- money. Names the owner (usernames are public) so you know it is the right code.
create or replace function public.referral_check(p_code text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); r record; v_name text;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if public.referral_used(v_me) >= (public.referral_spec() ->> 'max_redeem')::int then
    return jsonb_build_object('ok', false, 'reason', 'limit');
  end if;
  select * into r from public.referral_resolve(v_me, p_code);
  if r.owner is null then return jsonb_build_object('ok', false, 'reason', r.reason); end if;
  select username into v_name from public.profiles where id = r.owner;
  return jsonb_build_object('ok', true, 'username', v_name, 'award', (public.referral_spec() ->> 'award')::bigint);
end $$;
revoke all on function public.referral_check(text) from public, anon;
grant execute on function public.referral_check(text) to authenticated;

-- ---------------------------------------------------------------- redeem
create or replace function public.referral_redeem(p_code text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me    uuid := auth.uid();
  v_spec  jsonb := public.referral_spec();
  v_award bigint := (v_spec ->> 'award')::bigint;
  v_max   int := (v_spec ->> 'max_redeem')::int;
  r       record;
  v_paid  int;
  v_owner_award bigint;
  v_discs bigint;
  v_name  text;
  v_used  int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into r from public.referral_resolve(v_me, p_code);
  if r.owner is null then return jsonb_build_object('ok', false, 'reason', r.reason); end if;

  -- Both rows locked, lowest id first, then every count re-read under the lock.
  perform 1 from public.profiles where id in (v_me, r.owner) order by id for update;

  v_used := public.referral_used(v_me);
  if v_used >= v_max then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  if exists (select 1 from public.referral_redemptions where redeemer_id = v_me and owner_id = r.owner) then
    return jsonb_build_object('ok', false, 'reason', 'already');
  end if;

  select (select count(*) from public.referral_redemptions where owner_id = r.owner and owner_award > 0)::int
       + coalesce((select referral_paid_count from public.profiles where id = r.owner), 0)
    into v_paid;
  v_owner_award := case when v_paid < (v_spec ->> 'max_paid')::int then v_award else 0 end;

  insert into public.referral_redemptions (redeemer_id, owner_id, code, redeemer_award, owner_award)
  values (v_me, r.owner, upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')), v_award, v_owner_award);

  if v_owner_award > 0 then
    update public.profiles set discs = coalesce(discs, 0) + v_owner_award where id = r.owner;
  end if;
  update public.profiles set discs = coalesce(discs, 0) + v_award where id = v_me returning discs into v_discs;
  select username into v_name from public.profiles where id = r.owner;

  return jsonb_build_object('ok', true, 'reason', 'paid', 'award', v_award,
    'owner_paid', v_owner_award > 0, 'username', v_name, 'discs', v_discs,
    'used', v_used + 1, 'left', v_max - v_used - 1);
end $$;
revoke all on function public.referral_redeem(text) from public, anon;
grant execute on function public.referral_redeem(text) to authenticated;

-- Installed builds still call referral_claim with a ?ref= code on load. It now
-- redeems (and pays) under the same rules.
create or replace function public.referral_claim(p_code text)
returns jsonb language sql security definer
set search_path = public, pg_temp as $$ select public.referral_redeem(p_code) $$;
revoke all on function public.referral_claim(text) from public, anon;
grant execute on function public.referral_claim(text) to authenticated;

-- ---------------------------------------------------------------- the panel
-- Old keys kept (invited, paid, paid_count, capped, mine) for installed builds.
create or replace function public.referral_state()
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me   uuid := auth.uid();
  v_spec jsonb := public.referral_spec();
  v_inv  int; v_paid int; v_used int;
  v_list jsonb;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select (select count(*) from public.referral_redemptions where owner_id = v_me)::int
       + (select count(*) from public.referrals where referrer_id = v_me)::int,
         (select count(*) from public.referral_redemptions where owner_id = v_me and owner_award > 0)::int
       + coalesce((select referral_paid_count from public.profiles where id = v_me), 0)
    into v_inv, v_paid;
  v_used := public.referral_used(v_me);
  select coalesce(jsonb_agg(jsonb_build_object('username', p.username, 'at', x.redeemed_at) order by x.redeemed_at desc), '[]'::jsonb)
    into v_list
    from public.referral_redemptions x left join public.profiles p on p.id = x.owner_id
   where x.redeemer_id = v_me;
  return jsonb_build_object(
    'spec', v_spec,
    'code', (select code from public.referral_codes where user_id = v_me and length(code) < 8 order by created_at desc limit 1),
    'invited', v_inv, 'paid', v_paid, 'paid_count', v_paid,
    'capped', v_paid >= (v_spec ->> 'max_paid')::int,
    'used', v_used, 'left', greatest(0, (v_spec ->> 'max_redeem')::int - v_used),
    'redeemed', v_list,
    'mine', null);
end $$;
revoke all on function public.referral_state() from public, anon;
grant execute on function public.referral_state() to authenticated;

-- ---------------------------------------------------------------- deletion
-- From the latest copy (20261210120000_social_asks.sql) plus the three tables.
-- As an OWNER your redemptions are anonymised, not deleted: the redeemer's slot
-- stays spent.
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
    ['referral_redemptions','redeemer_id']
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

-- ---------------------------------------------------------------- retention
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_retention_referral_misses';
    perform cron.schedule('vinall_retention_referral_misses', '47 3 * * *',
      $q$delete from public.referral_misses where at < now() - interval '1 day'$q$);
  end if;
end $$;

-- ---------------------------------------------------------------- guards
do $$
begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public'
                and p.proname in ('referral_redeem', 'referral_claim', 'referral_check')
                and p.pronargs <> 1) then
    raise exception 'referral functions take a code and nothing else: the server owns the amount';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public'
              and tablename in ('referrals', 'referral_codes', 'referral_redemptions', 'referral_misses')
              and cmd <> 'SELECT') then
    raise exception 'referral tables must have no write policy';
  end if;
end $$;

commit;
