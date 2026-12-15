-- Badges, 1.0.2 (Native/Badges session). Idempotent.
--
-- OG NUMBERS. og_assign() (20261113200000) is serialised by an advisory lock
-- and idempotent, and numbers are never reused. The one gap: og_on_signup()
-- swallows any error so a signup can never fail, and then that account has
-- no number for ever. Two repairs, both through og_assign() so the lock and
-- the 999 ceiling still hold:
--   * a backfill here, oldest account first, for every account without one;
--   * og_ensure(): the signed-in person's own number, assigned now if the
--     signup trigger missed it. The client calls it when its own profile has
--     no number. It can only ever assign to auth.uid(), and only once.
-- A number already held never changes (pin_og_number_trg keeps
-- profiles.og_number equal to og_numbers).
--
-- TOP CRITIC. Was a client rule (`ratedAlbumCount >= 50`, computed by whoever
-- was looking), so it appeared and vanished with what each viewer could see.
-- Now a stored badge in profiles.badges, decided here from server-side facts:
--   * at least 100 albums rated (score 1-100),
--   * on at least 14 different days (rating_daily_inserts and updated_at,
--     both written by the server, never the client's ratedAt),
--   * a real spread: at least 12 different scores and a standard deviation of
--     at least 6 (a hundred 50s is not criticism).
-- Sticky: once earned it is never taken away. Everybody who showed it under
-- the old rule (50+ albums rated today) keeps it: grandfathered below, so no
-- profile loses a badge on the day this ships.
-- Awarded by critic_check() (the person, after rating) and nightly by
-- critic_award_all() (pg_cron). The badges pin lets these writes through
-- because they run as the function owner, not `authenticated`.

-- ---------------------------------------------------------------- OG
do $$
declare r record;
begin
  perform pg_advisory_xact_lock(hashtext('vinall_og_numbers'));
  for r in
    select u.id from auth.users u
    where not exists (select 1 from public.og_numbers o where o.user_id = u.id)
    order by u.created_at, u.id
  loop
    exit when public.og_assign(r.id) is null;
  end loop;
end $$;

update public.profiles p set og_number = o.n
  from public.og_numbers o where o.user_id = p.id and p.og_number is distinct from o.n;

create or replace function public.og_ensure() returns smallint
language plpgsql security definer set search_path = public, pg_temp as $$
declare v smallint;
begin
  if auth.uid() is null then return null; end if;
  select n into v from public.og_numbers where user_id = auth.uid();
  if v is not null then return v; end if;
  return public.og_assign(auth.uid());
end $$;
revoke all on function public.og_ensure() from public, anon;
grant execute on function public.og_ensure() to authenticated;

-- ---------------------------------------------------------------- Top Critic
-- Grandfather, FIRST application only (before critic_check() exists, so a
-- re-run never hands it to somebody who reached 50 under the new rules):
-- everyone the old client rule showed it to (50+ albums with a score) keeps
-- it. No notification: nothing changed for them.
do $$ begin
  if to_regprocedure('public.critic_check()') is null then
    update public.profiles p
       set badges = coalesce(p.badges, '[]'::jsonb) || '["critic"]'::jsonb
     where not (coalesce(p.badges, '[]'::jsonb) ? 'critic')
       and (select count(*) from public.ratings x
             where x.user_id = p.id and x.kind = 'album'
               and (x.data ->> 'score') ~ '^[0-9]+(\.[0-9]+)?$' and (x.data ->> 'score')::numeric > 0) >= 50;
  end if;
end $$;

create or replace function public.critic_qualifies(p_user uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  with a as (
    select (data ->> 'score')::numeric s, (updated_at at time zone 'utc')::date d
      from public.ratings
     where user_id = p_user and kind = 'album'
       and (data ->> 'score') ~ '^[0-9]+(\.[0-9]+)?$'
       and (data ->> 'score')::numeric between 1 and 100
  ), days as (
    select d from a
    union
    select day from public.rating_daily_inserts where user_id = p_user and kind = 'album' and n > 0
  )
  select (select count(*) from a) >= 100
     and (select count(*) from days) >= 14
     and (select count(distinct s) from a) >= 12
     and coalesce((select stddev_pop(s) from a), 0) >= 6
$$;
revoke all on function public.critic_qualifies(uuid) from public, anon, authenticated;

-- Adds the badge and tells the person once. Returns true when newly awarded.
create or replace function public._critic_award(p_user uuid) returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  update public.profiles
     set badges = coalesce(badges, '[]'::jsonb) || '["critic"]'::jsonb
   where id = p_user and not (coalesce(badges, '[]'::jsonb) ? 'critic');
  if not found then return false; end if;
  begin
    insert into public.notifications (user_id, actor_id, type, data)
    values (p_user, null, 'badge', jsonb_build_object('badge', 'critic'));
  exception when others then null;
  end;
  return true;
end $$;
revoke all on function public._critic_award(uuid) from public, anon, authenticated;

create or replace function public.critic_check() returns boolean
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and coalesce(badges, '[]'::jsonb) ? 'critic') then return true; end if;
  if not public.critic_qualifies(auth.uid()) then return false; end if;
  perform public._critic_award(auth.uid());
  return true;
end $$;
revoke all on function public.critic_check() from public, anon;
grant execute on function public.critic_check() to authenticated;

create or replace function public.critic_award_all() returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare r record; k int := 0;
begin
  for r in
    select p.id from public.profiles p
     where not (coalesce(p.badges, '[]'::jsonb) ? 'critic')
       and (select count(*) from public.ratings x where x.user_id = p.id and x.kind = 'album') >= 100
  loop
    if public.critic_qualifies(r.id) and public._critic_award(r.id) then k := k + 1; end if;
  end loop;
  return k;
end $$;
revoke all on function public.critic_award_all() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_critic_award';
    perform cron.schedule('vinall_critic_award', '23 4 * * *', $q$select public.critic_award_all()$q$);
  end if;
end $$;

-- ---------------------------------------------------------------- guards
do $$ begin
  if exists (select n from public.og_numbers group by n having count(*) > 1) then
    raise exception 'duplicate OG number';
  end if;
  if exists (select 1 from public.profiles p join public.og_numbers o on o.user_id = p.id where p.og_number is distinct from o.n) then
    raise exception 'profiles.og_number out of step with og_numbers';
  end if;
end $$;
