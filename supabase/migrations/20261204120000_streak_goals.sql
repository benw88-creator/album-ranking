-- ============================================================================
-- Streak goals (onboarding v3, Lab). A person commits to 3, 7, 14 or 30 days of
-- the daily login streak; the Discs are paid ONCE, by the server, when
-- profiles.login_streak (pinned, only wallet_daily_login moves it) has reached
-- the goal. Nothing is paid at commit, nothing is taken if the streak breaks:
-- the goal simply waits. Idempotent.
--
-- Money only moves in security definer functions (the pin trigger's escape
-- hatch is current_user). The table has no write policy, so a client cannot
-- choose a reward, back-date a goal or mark one claimed. The claim is one
-- row-locked read-check-write, so two taps / two devices pay once.
-- Rewards are the table in streak_goal_reward() and nowhere else; the client
-- prints what the server returns.
-- ============================================================================

create table if not exists public.streak_goals (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  goal       smallint not null check (goal in (3, 7, 14, 30)),
  set_at     timestamptz not null default now(),
  claimed_at timestamptz,
  reward     bigint
);
alter table public.streak_goals enable row level security;
drop policy if exists "streak_goals read own" on public.streak_goals;
create policy "streak_goals read own" on public.streak_goals for select
  using ((select auth.uid()) = user_id);

create or replace function public.streak_goal_reward(p_goal int)
returns bigint language sql immutable as $$
  select case p_goal when 3 then 3000 when 7 then 10000 when 14 then 25000 when 30 then 75000 else 0 end::bigint
$$;

create or replace function public.streak_goal_state()
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); g public.streak_goals; s int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into g from public.streak_goals where user_id = v_me;
  if not found then return jsonb_build_object('goal', null, 'streak', 0); end if;
  select coalesce(login_streak, 0) into s from public.profiles where id = v_me;
  return jsonb_build_object(
    'goal', g.goal, 'streak', s, 'reward', public.streak_goal_reward(g.goal),
    'claimed', g.claimed_at is not null, 'ready', g.claimed_at is null and g.goal is not null and s >= g.goal);
end $$;

-- Commit to a goal. Re-choosing is allowed until it has paid; a paid goal is final.
create or replace function public.streak_goal_set(p_days int)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_days is null or p_days not in (3, 7, 14, 30) then raise exception 'Pick 3, 7, 14 or 30 days'; end if;
  insert into public.streak_goals (user_id, goal) values (v_me, p_days)
  on conflict (user_id) do update set goal = excluded.goal, set_at = now()
    where public.streak_goals.claimed_at is null;
  return public.streak_goal_state();
end $$;

create or replace function public.streak_goal_claim()
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); g public.streak_goals; s int; r bigint; d bigint;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into g from public.streak_goals where user_id = v_me for update;
  if not found then return jsonb_build_object('claimed', false, 'reason', 'no_goal'); end if;
  if g.claimed_at is not null then return jsonb_build_object('claimed', false, 'reason', 'claimed_already'); end if;
  select coalesce(login_streak, 0) into s from public.profiles where id = v_me;
  if s < g.goal then
    return jsonb_build_object('claimed', false, 'reason', 'not_yet', 'streak', s, 'goal', g.goal);
  end if;
  r := public.streak_goal_reward(g.goal);
  update public.profiles set discs = discs + r where id = v_me returning discs into d;
  update public.streak_goals set claimed_at = now(), reward = r where user_id = v_me;
  return jsonb_build_object('claimed', true, 'earned', r, 'goal', g.goal, 'discs', d);
end $$;

revoke all on function public.streak_goal_state() from public, anon;
revoke all on function public.streak_goal_set(int) from public, anon;
revoke all on function public.streak_goal_claim() from public, anon;
grant execute on function public.streak_goal_state() to authenticated;
grant execute on function public.streak_goal_set(int) to authenticated;
grant execute on function public.streak_goal_claim() to authenticated;

-- Account deletion walks a hand-written list: the new table joins it.
create or replace function public.delete_my_data()
returns void
language plpgsql security definer
set search_path = public, pg_temp
as $$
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
    ['suggestions','user_id'], ['liked_songs','user_id'], ['streak_goals','user_id']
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
$$;
revoke all on function public.delete_my_data() from public, anon;
grant execute on function public.delete_my_data() to authenticated;
