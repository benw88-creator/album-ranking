-- Arcade 1.0.2 (Lab only so far): friend challenges for Guess from Tracklist,
-- Higher or Lower and Song Rush, and friends-only leaderboards for every game.
--
-- ---------------------------------------------------------------------------
-- Challenges: asynchronous, one sealed deck, two runs
-- ---------------------------------------------------------------------------
-- The Cover Fire pattern (blitz_matches + blitz_seeds), generalised: one row a
-- challenge, one sealed deck beside it. blitz_* is left alone (its clamp is
-- mirrored with Blitz.MAX_SCORE and it is on production).
--
--   * The deck is the round content itself, as TEXT: Tracklist's five album
--     titles and the exact tracks shown for each; Higher or Lower's pre-dealt
--     chain (album, artist, value); Song Rush's ordered song list. Both players
--     play from it, so the web (Deezer) and the native app (Apple) get the same
--     questions, and the catalogue is never asked twice. No artwork is stored:
--     each device looks sleeves up by name as the games already do.
--   * arcade_challenge_decks has RLS on and NO policies (the blitz_seeds rule).
--     arcade_challenges has RLS on and no policies either: the only reader is
--     arcade_challenge_list(), which hides the other player's score until you
--     have played. Every write is a definer function below.
--   * Only friends (mutual follows, social_are_friends, the rule Social uses)
--     can be challenged; blocks are refused by the existing
--     refuse_blocked_challenge() trigger and checked up front.
--   * start is one-shot. A second start never re-deals: it answers
--     in_progress and the client files what it has (or 0). Leaving ends your go.
--   * submit is idempotent: a repeat returns the stored result, never
--     overwrites. Late submissions (offline) are accepted until expires_at.
--     Scores are computed HERE from the sealed deck: Tracklist and Higher or
--     Lower through game_score() (the board's own formulas and "too fast"
--     floors; Tracklist's pool factor comes from the deck, not the client);
--     Song Rush is replayed from its event list (song index + time) with the
--     game's tiers and streak multiplier (assets/songrush.js TIER_PTS/mult).
--   * Higher or Lower: Value mode only (a "Your ratings" deck is one person's
--     own scores, so it cannot be put to two people), and every challenge play
--     spends one of the day's three runs through game_start_run().
--   * Expiry: 72 h. Nobody played = expired, no result. One played = they win
--     (the other forfeits, recorded as 0). A started run never filed by then
--     counts 0. Applied lazily in every call and hourly by pg_cron.
--   * Ties: winner_id null (a draw), as Cover Fire.
--   * Client scores are client-reported where the game is client-side (the
--     posture every minigame here has, documented in 20260916180000); the
--     server bounds, times and recomputes everything it can, and nothing
--     here pays Discs.
--
-- ---------------------------------------------------------------------------
-- Leaderboards: friends only, server side
-- ---------------------------------------------------------------------------
-- game_board always answers for you + your friends (mutual follows) and
-- ignores p_friends; signed out gets nothing (anon execute revoked).
-- game_finish ranks among friends (it ran two global counts per run);
-- game_board_artists lists only artists your friends have played; the
-- game_bests read policy is own rows only (it was `using (true)`: every best
-- readable over REST). score_beaten notifies friends, not one-way followers.
--
-- Idempotent. Backup of every replaced definition:
-- ~/VINALL-db-backups/2026-12-13-lab-pre-friend-challenges/.
-- Rollback: supabase/rollback/20261213120000_arcade_friend_challenges_rollback.sql

-- =========================================================== tables
create table if not exists public.arcade_challenges (
  id                   uuid primary key default gen_random_uuid(),
  game                 text not null check (game in ('tracklist', 'higherlower', 'songrush')),
  initiator_id         uuid not null references auth.users(id) on delete cascade,
  opponent_id          uuid not null references auth.users(id) on delete cascade,
  params               jsonb not null default '{}'::jsonb,
  status               text not null default 'pending'
                       check (status in ('pending', 'resolved', 'declined', 'cancelled', 'expired')),
  initiator_started_at timestamptz,
  initiator_done_at    timestamptz,
  initiator_score      integer,
  initiator_detail     jsonb,
  opponent_started_at  timestamptz,
  opponent_done_at     timestamptz,
  opponent_score       integer,
  opponent_detail      jsonb,
  winner_id            uuid,
  created_at           timestamptz not null default now(),
  expires_at           timestamptz not null default now() + interval '72 hours',
  resolved_at          timestamptz,
  check (initiator_id <> opponent_id)
);
create index if not exists arcade_challenges_init on public.arcade_challenges (initiator_id, created_at desc);
create index if not exists arcade_challenges_opp  on public.arcade_challenges (opponent_id, created_at desc);
create index if not exists arcade_challenges_open on public.arcade_challenges (expires_at) where status = 'pending';

create table if not exists public.arcade_challenge_decks (
  challenge_id uuid primary key references public.arcade_challenges(id) on delete cascade,
  deck         jsonb not null
);

alter table public.arcade_challenges      enable row level security;
alter table public.arcade_challenge_decks enable row level security;
revoke all on public.arcade_challenges, public.arcade_challenge_decks from anon, authenticated;

-- The body of 20261117120000_challenge_respects_blocks, unchanged (Lab does
-- not have that migration; production does). Attached only to this table.
create or replace function public.refuse_blocked_challenge()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.blocks b
             where (b.blocker_id = new.initiator_id and b.blocked_id = new.opponent_id)
                or (b.blocker_id = new.opponent_id and b.blocked_id = new.initiator_id)) then
    raise exception 'blocked' using errcode = '42501', hint = 'One of you has blocked the other.';
  end if;
  return new;
end $$;
revoke all on function public.refuse_blocked_challenge() from public, anon, authenticated;

drop trigger if exists refuse_blocked_challenge on public.arcade_challenges;
create trigger refuse_blocked_challenge before insert on public.arcade_challenges
  for each row execute function public.refuse_blocked_challenge();

-- =========================================================== helpers
-- Your friends: people you follow who follow you back.
create or replace function public._friend_ids(p_me uuid)
returns setof uuid language sql stable security definer set search_path = public, pg_temp as $$
  select f1.following_id from public.follows f1
    join public.follows f2 on f2.follower_id = f1.following_id and f2.following_id = p_me
   where f1.follower_id = p_me
$$;
revoke all on function public._friend_ids(uuid) from public, anon, authenticated;

create or replace function public._ac_notify(p_to uuid, p_actor uuid, p_type text, p_c public.arcade_challenges, p_extra jsonb)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.notifications (user_id, actor_id, type, data)
  select p_to, p_actor, p_type,
         jsonb_build_object('username', coalesce(p.username, 'someone'), 'avatar_url', coalesce(p.avatar_url, ''),
                            'challenge_id', p_c.id, 'game', p_c.game, 'label', coalesce(p_c.params->>'label', ''))
         || coalesce(p_extra, '{}'::jsonb)
    from public.profiles p where p.id = p_actor;
exception when others then
  null;  -- a result is worth more than its notification
end $$;
revoke all on function public._ac_notify(uuid, uuid, text, public.arcade_challenges, jsonb) from public, anon, authenticated;

-- What one participant may see. The other player's score only once you have
-- played (or it is over): a target known in advance is not the same game.
create or replace function public._ac_view(c public.arcade_challenges, p_me uuid)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  with s as (
    select (c.initiator_id = p_me) as init,
           case when c.initiator_id = p_me then c.opponent_id else c.initiator_id end as foe
  ), x as (
    select s.*,
      case when s.init then c.initiator_started_at else c.opponent_started_at end as my_start,
      case when s.init then c.initiator_done_at    else c.opponent_done_at    end as my_done,
      case when s.init then c.initiator_score      else c.opponent_score      end as my_score,
      case when s.init then c.initiator_detail     else c.opponent_detail     end as my_detail,
      case when s.init then c.opponent_started_at  else c.initiator_started_at end as their_start,
      case when s.init then c.opponent_done_at     else c.initiator_done_at    end as their_done,
      case when s.init then c.opponent_score       else c.initiator_score      end as their_score,
      case when s.init then c.opponent_detail      else c.initiator_detail     end as their_detail
    from s
  )
  select jsonb_build_object(
    'id', c.id, 'game', c.game, 'params', c.params, 'status', c.status,
    'role', case when x.init then 'initiator' else 'opponent' end,
    'created_at', c.created_at, 'expires_at', c.expires_at, 'resolved_at', c.resolved_at,
    'foe', jsonb_build_object('id', x.foe, 'username', coalesce(p.username, 'someone'), 'avatar_url', coalesce(p.avatar_url, '')),
    'mine', jsonb_build_object('started', x.my_start is not null, 'done', x.my_done is not null,
                               'score', x.my_score, 'detail', x.my_detail),
    'theirs', jsonb_build_object('started', x.their_start is not null, 'done', x.their_done is not null,
                                 'score', case when x.my_done is not null or c.status <> 'pending' then x.their_score end,
                                 'detail', case when x.my_done is not null or c.status <> 'pending' then x.their_detail end),
    'turn', (c.status = 'pending' and x.my_done is null),
    'outcome', case when c.status <> 'resolved' then null
                    when c.winner_id is null then 'draw'
                    when c.winner_id = p_me then 'won' else 'lost' end)
  from x left join public.profiles p on p.id = x.foe
$$;
revoke all on function public._ac_view(public.arcade_challenges, uuid) from public, anon, authenticated;

-- Both scored: decide it and tell both (the first to play is not on the page).
create or replace function public._ac_settle(p_id uuid)
returns public.arcade_challenges language plpgsql security definer set search_path = public, pg_temp as $$
declare c public.arcade_challenges;
begin
  update public.arcade_challenges set
    status = 'resolved', resolved_at = now(),
    winner_id = case when initiator_score > opponent_score then initiator_id
                     when opponent_score > initiator_score then opponent_id end
   where id = p_id and status = 'pending' and initiator_score is not null and opponent_score is not null
   returning * into c;
  if c.id is null then select * into c from public.arcade_challenges where id = p_id; return c; end if;
  perform public._ac_notify(c.initiator_id, c.opponent_id, 'arcade_result', c, jsonb_build_object(
    'outcome', case when c.winner_id is null then 'draw' when c.winner_id = c.initiator_id then 'won' else 'lost' end,
    'mine', c.initiator_score, 'theirs', c.opponent_score));
  perform public._ac_notify(c.opponent_id, c.initiator_id, 'arcade_result', c, jsonb_build_object(
    'outcome', case when c.winner_id is null then 'draw' when c.winner_id = c.opponent_id then 'won' else 'lost' end,
    'mine', c.opponent_score, 'theirs', c.initiator_score));
  return c;
end $$;
revoke all on function public._ac_settle(uuid) from public, anon, authenticated;

-- Past expires_at: nobody played -> expired; one played -> the other forfeits
-- at 0 and it is settled. p_user limits the sweep to one person's rows.
create or replace function public._ac_expire(p_user uuid default null)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare r public.arcade_challenges; n integer := 0;
begin
  for r in select * from public.arcade_challenges
            where status = 'pending' and expires_at <= now()
              and (p_user is null or initiator_id = p_user or opponent_id = p_user)
            for update skip locked loop
    n := n + 1;
    if r.initiator_score is null and r.opponent_score is null then
      update public.arcade_challenges set status = 'expired', resolved_at = now() where id = r.id;
    else
      update public.arcade_challenges set
        initiator_score  = coalesce(initiator_score, 0),
        initiator_detail = case when initiator_score is null then jsonb_build_object('forfeit', true) else initiator_detail end,
        initiator_done_at = coalesce(initiator_done_at, now()),
        opponent_score   = coalesce(opponent_score, 0),
        opponent_detail  = case when opponent_score is null then jsonb_build_object('forfeit', true) else opponent_detail end,
        opponent_done_at = coalesce(opponent_done_at, now())
       where id = r.id;
      perform public._ac_settle(r.id);
    end if;
  end loop;
  return n;
end $$;
revoke all on function public._ac_expire(uuid) from public, anon, authenticated;

-- Song Rush, replayed: [[song index or -1 for a wrong Enter, ms since Go], ...]
-- Mirrors assets/songrush.js: TIERS [10, 35], TIER_PTS [100, 150, 250],
-- mult x1.5 from 3 in a row, x2 from 6, x3 from 10; a wrong Enter ends the
-- streak. Raises on anything a real run cannot produce.
create or replace function public._ac_songrush_score(p_ev jsonb, p_songs integer, p_server_ms integer)
returns jsonb language plpgsql immutable set search_path = public, pg_temp as $$
declare
  e jsonb; i integer; t integer; last_t integer := 0; last_find integer := -100000;
  streak integer := 0; best integer := 0; deep integer := 0; found integer := 0; misses integer := 0;
  s integer := 0; seen integer[] := '{}';
begin
  if p_ev is null then p_ev := '[]'::jsonb; end if;
  if jsonb_typeof(p_ev) <> 'array' or jsonb_array_length(p_ev) > 600 then raise exception 'bad events'; end if;
  for e in select value from jsonb_array_elements(p_ev) loop
    if jsonb_typeof(e) <> 'array' or jsonb_array_length(e) <> 2 then raise exception 'bad event'; end if;
    i := (e->>0)::integer; t := (e->>1)::integer;
    if t < last_t or t < 0 or t > 61000 then raise exception 'bad time'; end if;
    last_t := t;
    if i = -1 then
      misses := misses + 1; streak := 0;
    else
      if i < 0 or i >= p_songs or i = any(seen) then raise exception 'bad song'; end if;
      if t - last_find < 150 then raise exception 'too fast'; end if;
      last_find := t; seen := seen || i; found := found + 1;
      streak := streak + 1; if streak > best then best := streak; end if;
      if i >= 35 then deep := deep + 1; end if;
      s := s + round((case when i < 10 then 100 when i < 35 then 150 else 250 end)
                     * (case when streak >= 10 then 3 when streak >= 6 then 2 when streak >= 3 then 1.5 else 1 end))::integer;
    end if;
  end loop;
  if p_server_ms is not null and last_t > p_server_ms + 2000 then raise exception 'ahead of the clock'; end if;
  return jsonb_build_object('score', s, 'found', found, 'streak', best, 'deep', deep, 'misses', misses);
end $$;
revoke all on function public._ac_songrush_score(jsonb, integer, integer) from public, anon, authenticated;

-- =========================================================== create
create or replace function public.arcade_challenge_create(p_game text, p_opponent uuid, p_label text, p_deck jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me    uuid := auth.uid();
  v_label text := nullif(left(btrim(coalesce(p_label, '')), 120), '');
  v_deck  jsonb;
  v_n     integer;
  v_pool  integer;
  c       public.arcade_challenges;
  e       jsonb;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  if p_game is null or p_game not in ('tracklist', 'higherlower', 'songrush') then return jsonb_build_object('error', 'unknown_game'); end if;
  if p_opponent is null or p_opponent = v_me then return jsonb_build_object('error', 'pick_someone_else'); end if;
  if exists (select 1 from public.blocks b where (b.blocker_id = v_me and b.blocked_id = p_opponent)
                                             or (b.blocker_id = p_opponent and b.blocked_id = v_me)) then
    return jsonb_build_object('error', 'blocked');
  end if;
  if not public.social_are_friends(v_me, p_opponent) then return jsonb_build_object('error', 'not_friends'); end if;
  if p_deck is null or jsonb_typeof(p_deck) <> 'object' or octet_length(p_deck::text) > 150000 then
    return jsonb_build_object('error', 'bad_deck');
  end if;

  -- A double tap (or a retry after a dropped reply) returns the challenge it made.
  select * into c from public.arcade_challenges
   where initiator_id = v_me and opponent_id = p_opponent and game = p_game and status = 'pending'
     and initiator_started_at is null and created_at > now() - interval '2 minutes'
   order by created_at desc limit 1;
  if c.id is not null then return public._ac_view(c, v_me) || jsonb_build_object('duplicate', true); end if;

  if (select count(*) from public.arcade_challenges where initiator_id = v_me and created_at > now() - interval '1 hour') >= 30 then
    return jsonb_build_object('error', 'rate_limited');
  end if;
  if (select count(*) from public.arcade_challenges
       where status = 'pending' and game = p_game
         and ((initiator_id = v_me and opponent_id = p_opponent) or (initiator_id = p_opponent and opponent_id = v_me))) >= 3 then
    return jsonb_build_object('error', 'too_many_open');
  end if;

  -- The deck, rebuilt from what is allowed, so nothing extra rides along.
  begin
    if p_game = 'tracklist' then
      if v_label is null then return jsonb_build_object('error', 'artist_required'); end if;
      v_pool := (p_deck->>'pool')::integer;
      if v_pool is null or v_pool < 5 or v_pool > 200 or jsonb_typeof(p_deck->'r') <> 'array' or jsonb_array_length(p_deck->'r') <> 5 then
        return jsonb_build_object('error', 'bad_deck');
      end if;
      select jsonb_agg(jsonb_build_object(
               'n', left(x.value->>'n', 300),
               'y', left(coalesce(x.value->>'y', ''), 8),
               't', (select jsonb_agg(left(tt.value #>> '{}', 300)) from jsonb_array_elements(x.value->'t') tt)) order by x.ord)
        into v_deck from jsonb_array_elements(p_deck->'r') with ordinality x(value, ord);
      for e in select value from jsonb_array_elements(v_deck) loop
        if coalesce(btrim(e->>'n'), '') = '' or jsonb_typeof(e->'t') <> 'array'
           or jsonb_array_length(e->'t') < 1 or jsonb_array_length(e->'t') > 5 then
          return jsonb_build_object('error', 'bad_deck');
        end if;
      end loop;
      v_deck := jsonb_build_object('r', v_deck, 'pool', v_pool);
      v_n := 5;
    elsif p_game = 'higherlower' then
      if jsonb_typeof(p_deck->'c') <> 'array' or jsonb_array_length(p_deck->'c') < 6 or jsonb_array_length(p_deck->'c') > 40 then
        return jsonb_build_object('error', 'bad_deck');
      end if;
      select jsonb_agg(jsonb_build_object('n', left(x.value->>'n', 300), 'a', left(coalesce(x.value->>'a', ''), 200),
                                          'v', (x.value->>'v')::bigint) order by x.ord)
        into v_deck from jsonb_array_elements(p_deck->'c') with ordinality x(value, ord);
      for e in select value from jsonb_array_elements(v_deck) loop
        if coalesce(btrim(e->>'n'), '') = '' or (e->>'v')::bigint is null or (e->>'v')::bigint <= 0 then
          return jsonb_build_object('error', 'bad_deck');
        end if;
      end loop;
      v_deck := jsonb_build_object('c', v_deck);
      v_n := jsonb_array_length(v_deck->'c');
      v_label := 'Value';
    else
      if v_label is null then return jsonb_build_object('error', 'artist_required'); end if;
      if jsonb_typeof(p_deck->'s') <> 'array' or jsonb_array_length(p_deck->'s') < 25 or jsonb_array_length(p_deck->'s') > 1500 then
        return jsonb_build_object('error', 'bad_deck');
      end if;
      select jsonb_agg(left(x.value #>> '{}', 200) order by x.ord) into v_deck
        from jsonb_array_elements(p_deck->'s') with ordinality x(value, ord);
      if exists (select 1 from jsonb_array_elements_text(v_deck) t where btrim(t) = '') then
        return jsonb_build_object('error', 'bad_deck');
      end if;
      v_deck := jsonb_build_object('s', v_deck, 'ms', 60000);
      v_n := jsonb_array_length(v_deck->'s');
    end if;
  exception when others then
    return jsonb_build_object('error', 'bad_deck');
  end;

  insert into public.arcade_challenges (game, initiator_id, opponent_id, params)
  values (p_game, v_me, p_opponent, jsonb_build_object('label', v_label, 'n', v_n))
  returning * into c;
  insert into public.arcade_challenge_decks (challenge_id, deck) values (c.id, v_deck);

  perform public._ac_notify(p_opponent, v_me, 'arcade_challenge', c, null);
  return public._ac_view(c, v_me);
end $$;

-- =========================================================== start
-- The only route to the deck. One-shot per player.
create or replace function public.arcade_challenge_start(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me   uuid := auth.uid();
  c      public.arcade_challenges;
  v_init boolean;
  v_runs jsonb;
  v_deck jsonb;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  perform public._ac_expire(v_me);
  select * into c from public.arcade_challenges where id = p_id for update;
  if c.id is null or (v_me <> c.initiator_id and v_me <> c.opponent_id) then return jsonb_build_object('error', 'not_found'); end if;
  if c.status <> 'pending' then return jsonb_build_object('error', c.status, 'challenge', public._ac_view(c, v_me)); end if;
  v_init := (v_me = c.initiator_id);
  if (v_init and c.initiator_done_at is not null) or (not v_init and c.opponent_done_at is not null) then
    return jsonb_build_object('error', 'already_played', 'challenge', public._ac_view(c, v_me));
  end if;
  if (v_init and c.initiator_started_at is not null) or (not v_init and c.opponent_started_at is not null) then
    -- The questions have been seen: never dealt again. The client files what it has.
    return jsonb_build_object('error', 'in_progress', 'challenge', public._ac_view(c, v_me));
  end if;
  if exists (select 1 from public.blocks b where (b.blocker_id = c.initiator_id and b.blocked_id = c.opponent_id)
                                             or (b.blocker_id = c.opponent_id and b.blocked_id = c.initiator_id)) then
    return jsonb_build_object('error', 'blocked');
  end if;

  -- Higher or Lower: a challenge go is one of the day's three runs.
  if c.game = 'higherlower' then
    v_runs := public.game_start_run('higherlower');
    if not coalesce((v_runs->>'allowed')::boolean, false) then
      return jsonb_build_object('error', 'no_runs', 'remaining', 0);
    end if;
  end if;

  if v_init then
    update public.arcade_challenges set initiator_started_at = now() where id = p_id returning * into c;
  else
    update public.arcade_challenges set opponent_started_at = now() where id = p_id returning * into c;
  end if;
  select deck into v_deck from public.arcade_challenge_decks where challenge_id = p_id;
  return jsonb_build_object('challenge', public._ac_view(c, v_me), 'deck', v_deck, 'now', now(),
                            'started_at', case when v_init then c.initiator_started_at else c.opponent_started_at end,
                            'remaining', v_runs->'remaining');
end $$;

-- =========================================================== submit
create or replace function public.arcade_challenge_submit(p_id uuid, p_result jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_me     uuid := auth.uid();
  c        public.arcade_challenges;
  v_init   boolean;
  v_start  timestamptz;
  v_deck   jsonb;
  v_srv    integer;
  v_ms     integer;
  v_score  integer;
  v_detail jsonb;
  v_r      jsonb := coalesce(p_result, '{}'::jsonb);
  v_other  uuid;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  select * into c from public.arcade_challenges where id = p_id for update;
  if c.id is null or (v_me <> c.initiator_id and v_me <> c.opponent_id) then return jsonb_build_object('error', 'not_found'); end if;
  v_init := (v_me = c.initiator_id);

  -- Idempotent: the stored result stands, whatever a retry says.
  if (v_init and c.initiator_done_at is not null) or (not v_init and c.opponent_done_at is not null) then
    return jsonb_build_object('challenge', public._ac_view(c, v_me), 'duplicate', true);
  end if;
  v_start := case when v_init then c.initiator_started_at else c.opponent_started_at end;
  if v_start is null then return jsonb_build_object('error', 'not_started'); end if;
  if c.status <> 'pending' or c.expires_at <= now() then
    perform public._ac_expire(v_me);
    select * into c from public.arcade_challenges where id = p_id;
    return jsonb_build_object('error', 'expired', 'challenge', public._ac_view(c, v_me));
  end if;

  select deck into v_deck from public.arcade_challenge_decks where challenge_id = p_id;
  v_srv := least(extract(epoch from (now() - v_start)) * 1000, 2000000000)::integer;
  -- The run's own clock where it is sooner (an offline filing arrives late),
  -- never longer than the server has seen.
  v_ms := least(v_srv, greatest(coalesce((v_r->>'ms')::integer, v_srv), 0));

  begin
    if c.game = 'tracklist' then
      v_score := public.game_score('tracklist', 'artist',
        jsonb_build_object('correct', least(greatest(coalesce((v_r->>'correct')::integer, 0), 0), 5),
                           'pool', (v_deck->>'pool')::integer), v_ms, v_me, null);
      v_detail := jsonb_build_object('correct', least(greatest(coalesce((v_r->>'correct')::integer, 0), 0), 5), 'ms', v_ms);
    elsif c.game = 'higherlower' then
      if coalesce((v_r->>'streak')::integer, 0) > jsonb_array_length(v_deck->'c') - 1 then raise exception 'past the deck'; end if;
      v_score := public.game_score('higherlower', 'streams',
        jsonb_build_object('streak', greatest(coalesce((v_r->>'streak')::integer, 0), 0)), v_ms, v_me, null);
      v_detail := jsonb_build_object('streak', greatest(coalesce((v_r->>'streak')::integer, 0), 0), 'ms', v_ms);
    else
      v_detail := public._ac_songrush_score(v_r->'ev', jsonb_array_length(v_deck->'s'), v_srv);
      v_score := (v_detail->>'score')::integer;
    end if;
  exception when others then
    v_score := 0;
    v_detail := jsonb_build_object('rejected', sqlerrm, 'ms', v_ms);
  end;
  if coalesce((v_r->>'abandoned')::boolean, false) then v_detail := v_detail || jsonb_build_object('left', true); end if;

  if v_init then
    update public.arcade_challenges set initiator_score = v_score, initiator_detail = v_detail, initiator_done_at = now()
     where id = p_id returning * into c;
  else
    update public.arcade_challenges set opponent_score = v_score, opponent_detail = v_detail, opponent_done_at = now()
     where id = p_id returning * into c;
  end if;

  v_other := case when v_init then c.opponent_id else c.initiator_id end;
  if c.initiator_score is not null and c.opponent_score is not null then
    c := public._ac_settle(p_id);
  else
    perform public._ac_notify(v_other, v_me, 'arcade_turn', c, null);
  end if;
  return jsonb_build_object('challenge', public._ac_view(c, v_me));
end $$;

-- =========================================================== decline / withdraw
-- The opponent declines, or the initiator withdraws, while the opponent has
-- not started. Quiet: no notification.
create or replace function public.arcade_challenge_decline(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); c public.arcade_challenges;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  select * into c from public.arcade_challenges where id = p_id for update;
  if c.id is null or (v_me <> c.initiator_id and v_me <> c.opponent_id) then return jsonb_build_object('error', 'not_found'); end if;
  if c.status <> 'pending' then return jsonb_build_object('error', c.status, 'challenge', public._ac_view(c, v_me)); end if;
  if c.opponent_started_at is not null then return jsonb_build_object('error', 'in_play', 'challenge', public._ac_view(c, v_me)); end if;
  update public.arcade_challenges
     set status = case when v_me = c.opponent_id then 'declined' else 'cancelled' end, resolved_at = now()
   where id = p_id returning * into c;
  return jsonb_build_object('challenge', public._ac_view(c, v_me));
end $$;

-- =========================================================== list
create or replace function public.arcade_challenge_list(p_game text default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); v_out jsonb;
begin
  if v_me is null then return '[]'::jsonb; end if;
  perform public._ac_expire(v_me);
  select coalesce(jsonb_agg(public._ac_view(c, v_me) order by
           (c.status = 'pending') desc, c.created_at desc), '[]'::jsonb)
    into v_out
    from public.arcade_challenges c
   where c.id in (select a.id from public.arcade_challenges a
           where (a.initiator_id = v_me or a.opponent_id = v_me)
             and (p_game is null or a.game = p_game)
             and a.created_at > now() - interval '30 days'
             and not exists (select 1 from public.blocks b
                              where (b.blocker_id = v_me and b.blocked_id in (a.initiator_id, a.opponent_id))
                                 or (b.blocked_id = v_me and b.blocker_id in (a.initiator_id, a.opponent_id)))
           order by (a.status = 'pending') desc, a.created_at desc
           limit 60);
  return v_out;
end $$;

revoke all on function public.arcade_challenge_create(text, uuid, text, jsonb) from public, anon;
revoke all on function public.arcade_challenge_start(uuid)                     from public, anon;
revoke all on function public.arcade_challenge_submit(uuid, jsonb)             from public, anon;
revoke all on function public.arcade_challenge_decline(uuid)                   from public, anon;
revoke all on function public.arcade_challenge_list(text)                      from public, anon;
grant execute on function public.arcade_challenge_create(text, uuid, text, jsonb) to authenticated;
grant execute on function public.arcade_challenge_start(uuid)                     to authenticated;
grant execute on function public.arcade_challenge_submit(uuid, jsonb)             to authenticated;
grant execute on function public.arcade_challenge_decline(uuid)                   to authenticated;
grant execute on function public.arcade_challenge_list(text)                      to authenticated;

-- Hourly sweep, so a forgotten challenge still tells both players how it ended.
do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'vinall_arcade_challenge_expiry';
    perform cron.schedule('vinall_arcade_challenge_expiry', '17 * * * *', 'select public._ac_expire(null)');
  end if;
end $cron$;

-- =========================================================== friends-only boards
create or replace function public._game_rank(p_game text, p_mode text, p_artist text, p_day integer,
                                             p_score integer, p_ms integer, p_me uuid, p_friends boolean)
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  -- Friends only, whatever p_friends says (kept for the signature): you and
  -- the people you follow who follow you back.
  select jsonb_build_object(
    'rank', 1 + count(*) filter (where b.score > p_score or (b.score = p_score and b.elapsed_ms < p_ms)),
    'total', count(*))
  from public.game_bests b
  where b.game = p_game and b.mode = p_mode and b.artist_key = p_artist and b.day = p_day
    and (b.user_id = p_me or b.user_id in (select public._friend_ids(p_me)))
$$;
revoke all on function public._game_rank(text, text, text, integer, integer, integer, uuid, boolean) from public, anon, authenticated;

create or replace function public.game_board(p_game text, p_mode text, p_artist text default '*',
                                             p_day integer default -1, p_friends boolean default true,
                                             p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare
  v_me   uuid := auth.uid();
  v_rows jsonb;
  v_mine public.game_bests;
  v_rank jsonb;
  v_akey text := coalesce(nullif(p_artist, ''), '*');
  v_day  integer := coalesce(p_day, -1);
  v_fr   integer;
begin
  -- 1.0.2: every board is friends only. Signed out has no board at all.
  if v_me is null then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'me', null, 'friends', 0);
  end if;
  select count(*) into v_fr from public._friend_ids(v_me);
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  select coalesce(jsonb_agg(x order by x.rk), '[]'::jsonb) into v_rows from (
    select b.user_id, b.score, b.elapsed_ms, b.artist_label, b.achieved_at,
           p.username, p.avatar_url,
           row_number() over (order by b.score desc, b.elapsed_ms asc, b.achieved_at asc) as rk
    from public.game_bests b
    left join public.profiles p on p.id = b.user_id
    where b.game = p_game and b.mode = p_mode and b.artist_key = v_akey and b.day = v_day
      and (b.user_id = v_me or b.user_id in (select public._friend_ids(v_me)))
    order by b.score desc, b.elapsed_ms asc, b.achieved_at asc
    limit p_limit) x;

  select * into v_mine from public.game_bests
    where game = p_game and mode = p_mode and artist_key = v_akey and day = v_day and user_id = v_me;
  if v_mine.user_id is not null then
    v_rank := public._game_rank(p_game, p_mode, v_akey, v_day, v_mine.score, v_mine.elapsed_ms, v_me, true);
  else
    v_rank := public._game_rank(p_game, p_mode, v_akey, v_day, 2147483647, 0, v_me, true);
    v_rank := jsonb_build_object('rank', null, 'total', (v_rank->>'total')::int);
  end if;

  return jsonb_build_object('rows', v_rows, 'total', v_rank->'total', 'friends', v_fr,
    'me', case when v_mine.user_id is null then null else jsonb_build_object(
      'rank', v_rank->'rank', 'score', v_mine.score, 'elapsed_ms', v_mine.elapsed_ms,
      'artist_label', v_mine.artist_label) end);
end $$;

create or replace function public.game_board_artists(p_game text, p_mode text, p_q text default '')
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('key', a.artist_key, 'label', a.label, 'players', a.n) order by a.n desc, a.label), '[]'::jsonb)
  from (
    select artist_key, max(artist_label) as label, count(*) as n
    from public.game_bests
    where game = p_game and mode = p_mode and day = -1 and artist_key <> '*'
      and auth.uid() is not null
      and (user_id = auth.uid() or user_id in (select public._friend_ids(auth.uid())))
      and (coalesce(p_q, '') = '' or artist_label ilike '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    group by artist_key
    order by count(*) desc, max(artist_label)
    limit 12) a
$$;

revoke all on function public.game_board(text, text, text, integer, boolean, integer) from public, anon;
revoke all on function public.game_board_artists(text, text, text) from public, anon;
grant execute on function public.game_board(text, text, text, integer, boolean, integer) to authenticated;
grant execute on function public.game_board_artists(text, text, text) to authenticated;

-- Own rows only over REST; boards are read through the definer functions.
drop policy if exists game_bests_read on public.game_bests;
create policy game_bests_read on public.game_bests for select to authenticated using (user_id = auth.uid());

do $mig$
declare v_def text;
begin
  -- game_finish: rank among friends (it ran two global counts per run).
  v_def := pg_get_functiondef('public.game_finish(uuid,jsonb)'::regprocedure);
  if position('v_me, false)' in v_def) > 0 then
    execute replace(v_def, 'v_me, false)', 'v_me, true)');
  end if;

  -- score_beaten: friends (mutual), as every board now is.
  v_def := pg_get_functiondef('public.notify_score_beaten()'::regprocedure);
  if position('join public.follows f2' in v_def) = 0 then
    if position('join public.follows f on f.follower_id = b.user_id and f.following_id = new.user_id' in v_def) = 0 then
      raise exception 'Unexpected notify_score_beaten: no follows join to extend';
    end if;
    execute replace(v_def, 'join public.follows f on f.follower_id = b.user_id and f.following_id = new.user_id',
      'join public.follows f on f.follower_id = b.user_id and f.following_id = new.user_id
        join public.follows f2 on f2.follower_id = new.user_id and f2.following_id = b.user_id');
  end if;

  -- delete_my_data: both sides of a challenge go with the account.
  v_def := pg_get_functiondef('public.delete_my_data()'::regprocedure);
  if position('''arcade_challenges''' in v_def) = 0 then
    if position($x$['fy_events','user_id']$x$ in v_def) = 0 then
      raise exception 'Unexpected delete_my_data: no fy_events pair to extend';
    end if;
    execute replace(v_def, $x$['fy_events','user_id']$x$,
      $x$['fy_events','user_id'], ['arcade_challenges','initiator_id'], ['arcade_challenges','opponent_id']$x$);
  end if;
end $mig$;

-- =========================================================== guards
do $$
declare v jsonb;
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('arcade_challenges', 'arcade_challenge_decks')) then
    raise exception 'arcade_challenges / arcade_challenge_decks must have no policy: only the arcade_challenge_* functions read them';
  end if;
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'game_bests' and qual = 'true') then
    raise exception 'game_bests is still readable by everybody';
  end if;
  if position('v_me, false)' in pg_get_functiondef('public.game_finish(uuid,jsonb)'::regprocedure)) > 0 then
    raise exception 'game_finish still ranks globally';
  end if;
  if position('arcade_challenges' in pg_get_functiondef('public.delete_my_data()'::regprocedure)) = 0 then
    raise exception 'delete_my_data does not remove arcade_challenges';
  end if;
  if position('push_devices' in pg_get_functiondef('public.delete_my_data()'::regprocedure)) = 0 then
    raise exception 'delete_my_data lost push_devices';
  end if;
  if has_function_privilege('anon', 'public.game_board(text,text,text,integer,boolean,integer)', 'execute') then
    raise exception 'anon can still read a board';
  end if;
  -- Song Rush replay agrees with the client: 3 top-ten finds = 100 + 100 + 150.
  v := public._ac_songrush_score('[[0,1000],[1,2000],[2,3000]]'::jsonb, 40, 60000);
  if (v->>'score')::int <> 350 then raise exception 'songrush replay disagrees with the client: %', v; end if;
  -- A miss resets the streak; a deep cut is 250.
  v := public._ac_songrush_score('[[0,1000],[1,2000],[-1,2500],[36,4000]]'::jsonb, 40, 60000);
  if (v->>'score')::int <> 450 or (v->>'deep')::int <> 1 then raise exception 'songrush streak/deep wrong: %', v; end if;
  raise notice 'Arcade challenges: decks sealed, boards friends only.';
end $$;
