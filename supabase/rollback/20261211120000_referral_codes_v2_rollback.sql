-- Rollback for 20261211120000_referral_codes_v2.sql (Lab). Restores the v1 referral
-- functions verbatim from 20260918100000 and delete_my_data() from 20261210120000.
-- Discs already paid by v2 redemptions are NOT clawed back; dump referral_redemptions
-- first if they matter. Codes allocated by v2 stop resolving.
begin;
do $$ begin if exists (select 1 from pg_extension where extname = 'pg_cron') then perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_retention_referral_misses'; end if; end $$;
drop function if exists public.referral_redeem(text);
drop function if exists public.referral_check(text);
drop function if exists public.referral_resolve(uuid, text);
drop function if exists public.referral_used(uuid);
drop function if exists public.referral_alloc(uuid);
drop table if exists public.referral_misses;
drop table if exists public.referral_redemptions;
drop table if exists public.referral_codes;
drop function if exists public.referral_claim(text);
create or replace function public.referral_spec()
returns jsonb
language sql immutable
as $$
  select jsonb_build_object(
    'award',       20000,   -- each side, once
    'req_albums',  10,      -- the referred account must have rated this many
    'max_paid',    5,       -- lifetime paid referrals per referrer
    'new_days',    14       -- how new an account must be to claim a code
  );
$$;
grant execute on function public.referral_spec() to anon, authenticated;
create or replace function public.referral_my_code()
returns text
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_me    uuid := auth.uid();
  v_code  text;
  v_try   text;
  v_i     integer := 0;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select referral_code into v_code from public.profiles where id = v_me;
  if v_code is not null then return v_code; end if;

  loop
    v_i := v_i + 1;
    if v_i > 40 then raise exception 'Could not allocate a code'; end if;
    v_try := '';
    for _j in 1..8 loop
      v_try := v_try || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where referral_code = v_try);
  end loop;

  update public.profiles set referral_code = v_try where id = v_me;
  return v_try;
end $$;
grant execute on function public.referral_my_code() to authenticated;
create or replace function public.referral_claim(p_code text)
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_me     uuid := auth.uid();
  v_spec   jsonb := public.referral_spec();
  v_ref    uuid;
  v_born   timestamptz;
  v_code   text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if v_code = '' then return jsonb_build_object('ok', false, 'reason', 'no_code'); end if;

  if exists (select 1 from public.referrals where referred_id = v_me) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;

  select id into v_ref from public.profiles where referral_code = v_code;
  if v_ref is null then return jsonb_build_object('ok', false, 'reason', 'unknown_code'); end if;
  if v_ref = v_me then return jsonb_build_object('ok', false, 'reason', 'self'); end if;

  -- "Verified as new, not an existing account." There is no onboarding event
  -- in this app, so account age is the honest test.
  select created_at into v_born from auth.users where id = v_me;
  if v_born is null then raise exception 'No account'; end if;
  if v_born < now() - ((v_spec ->> 'new_days')::int * interval '1 day') then
    return jsonb_build_object('ok', false, 'reason', 'not_new');
  end if;

  insert into public.referrals (referred_id, referrer_id, code)
  values (v_me, v_ref, v_code)
  on conflict (referred_id) do nothing;

  update public.profiles set referred_by = v_ref where id = v_me;

  return jsonb_build_object('ok', true, 'reason', 'claimed');
end $$;
grant execute on function public.referral_claim(text) to authenticated;
create or replace function public.referral_state()
returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
declare
  v_me     uuid := auth.uid();
  v_spec   jsonb := public.referral_spec();
  v_code   text;
  v_paid   integer;
  v_inv    integer;
  v_done   integer;
  v_mine   public.referrals;
  v_albums integer;
  v_conf   timestamptz;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select referral_code, coalesce(referral_paid_count, 0)
    into v_code, v_paid from public.profiles where id = v_me;

  select count(*), count(paid_at) into v_inv, v_done
    from public.referrals where referrer_id = v_me;

  select * into v_mine from public.referrals where referred_id = v_me;
  select count(*) into v_albums from public.ratings where user_id = v_me and kind = 'album';
  select email_confirmed_at into v_conf from auth.users where id = v_me;

  return jsonb_build_object(
    'spec',        v_spec,
    'code',        v_code,
    'invited',     coalesce(v_inv, 0),
    'paid',        coalesce(v_done, 0),
    'paid_count',  coalesce(v_paid, 0),
    'capped',      coalesce(v_paid, 0) >= (v_spec ->> 'max_paid')::int,
    'mine',        case when v_mine.referred_id is null then null else jsonb_build_object(
                     'claimed', true,
                     'settled', v_mine.paid_at is not null,
                     'confirmed', v_conf is not null,
                     'albums', coalesce(v_albums, 0),
                     'need',   (v_spec ->> 'req_albums')::int) end);
end $$;
grant execute on function public.referral_state() to authenticated;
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
commit;
