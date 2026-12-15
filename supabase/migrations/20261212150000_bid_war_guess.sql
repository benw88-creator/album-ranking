-- Bid Wars 1.0.2: Value Mode becomes a guessing game (mode 'guess').
--
-- Each war deals five records. Each player guesses how many times the record's
-- English Wikipedia article was read over the twelve complete months named on
-- the board (Wikimedia pageviews, user agent, all access: the `readers` figure
-- api/_streams.js already fetches, WITHOUT VINALL Value's rater uplift and with
-- no floor: a record with no article is never dealt). The closer guess takes
-- the record; an exact tie takes nothing (the old tie rule). Most records won
-- wins the war; equal counts draw. Payouts are unchanged: war_award(), win
-- 3,000 / draw 1,500 / loss 800, three paid settlements a day.
--
-- Resolution lives INSIDE bid_war_submit, dispatched on mode, rather than in a
-- second function: with two submit functions a player could settle a guess war
-- through the old "higher bid wins" rule. 'streams' and 'market' wars still
-- settle exactly as before (production may hold pending ones at promotion).
--
-- Built programmatically from the live definitions (2026-12-12), so only the
-- marked blocks differ. Idempotent. Rollback: supabase/rollback/20261212150000_bid_war_guess_rollback.sql

alter table public.bid_wars drop constraint if exists bid_wars_mode_check;
alter table public.bid_wars add constraint bid_wars_mode_check check (mode in ('streams', 'market', 'guess'));

CREATE OR REPLACE FUNCTION public.bid_war_create_from(p_initiator uuid, p_opponent uuid, p_records jsonb, p_mode text DEFAULT 'streams'::text)
 RETURNS bid_wars
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare v_war public.bid_wars;
begin
  if p_initiator is null or p_opponent is null then raise exception 'Missing player'; end if;
  if p_initiator = p_opponent then raise exception 'You cannot challenge yourself'; end if;
  if p_mode not in ('streams', 'market', 'guess') then raise exception 'Unknown mode: %', p_mode; end if;
  if not exists (select 1 from public.profiles where id = p_opponent) then
    raise exception 'That player does not exist';
  end if;
  if jsonb_array_length(p_records) <> 5 then raise exception 'A war needs five records'; end if;

  if exists (
    select 1 from public.bid_wars
    where status = 'pending'
      and ((initiator_id = p_initiator and opponent_id = p_opponent)
        or (initiator_id = p_opponent and opponent_id = p_initiator))
  ) then
    raise exception 'You already have a war running with them';
  end if;

  insert into public.bid_wars (initiator_id, opponent_id, records, mode)
  values (p_initiator, p_opponent,
          (select jsonb_agg(r - 'value') from jsonb_array_elements(p_records) r),
          p_mode)
  returning * into v_war;

  insert into public.bid_war_values (war_id, album_id, value)
  select v_war.id, r->>'album_id', (r->>'value')::bigint
  from jsonb_array_elements(p_records) r;

  insert into public.notifications (user_id, actor_id, type, data)
  select p_opponent, p_initiator, 'bid_war_challenge',
         jsonb_build_object('username', coalesce(p.username, 'someone'),
                            'avatar_url', coalesce(p.avatar_url, ''),
                            'war_id', v_war.id,
                            'mode', p_mode)
  from public.profiles p where p.id = p_initiator;

  return v_war;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.bid_war_submit(p_war uuid, p_bids jsonb)
 RETURNS bid_wars
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me      uuid := auth.uid();
  v_war     public.bid_wars;
  v_other   uuid;
  v_sum     numeric;
  v_a       jsonb;
  v_b       jsonb;
  v_ta      numeric := 0;
  v_tb      numeric := 0;
  v_records jsonb := '[]'::jsonb;
  v_winner  uuid;
  v_val     numeric;
  v_bid_a   numeric;
  v_bid_b   numeric;
  v_key     text;
  r         jsonb;
  v_pay_a   integer;
  v_pay_b   integer;
  v_paid_a  integer;
  v_paid_b  integer;
  v_side    text;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into v_war from public.bid_wars where id = p_war for update;
  if v_war.id is null then raise exception 'War not found'; end if;
  if v_me <> v_war.initiator_id and v_me <> v_war.opponent_id then
    raise exception 'Not your war';
  end if;
  if v_war.status <> 'pending' then raise exception 'This war is already settled'; end if;
  if exists (select 1 from public.bid_war_bids where war_id = p_war and user_id = v_me) then
    raise exception 'You have already bid on this war';
  end if;

  -- Validate against the board, not against anything the client claims.
  if jsonb_typeof(p_bids) <> 'object' then raise exception 'Malformed bids'; end if;

  if exists (
    select 1 from jsonb_each_text(p_bids) b
    where b.key not in (select x->>'album_id' from jsonb_array_elements(v_war.records) x)
  ) then raise exception 'Bid placed on a record that is not in this war'; end if;

  if exists (select 1 from jsonb_each_text(p_bids) b where b.value !~ '^[0-9]+$') then
    raise exception 'Bids must be whole, non-negative numbers';
  end if;

  if v_war.mode = 'guess' then
    -- A guess on every record (the keys were checked against the board above,
    -- and an object cannot repeat one), and nothing absurd.
    if (select count(*) from jsonb_each_text(p_bids)) <> jsonb_array_length(v_war.records) then
      raise exception 'Guess every record before you lock in';
    end if;
    if exists (select 1 from jsonb_each_text(p_bids) b where length(b.value) > 12) then
      raise exception 'That guess is too big';
    end if;
  else
    select coalesce(sum(b.value::numeric), 0) into v_sum from jsonb_each_text(p_bids) b;
    if v_sum > v_war.chips then
      raise exception 'That spends % chips but you only have %', v_sum, v_war.chips;
    end if;
  end if;

  insert into public.bid_war_bids (war_id, user_id, bids) values (p_war, v_me, p_bids);

  v_other := case when v_me = v_war.initiator_id
                  then v_war.opponent_id else v_war.initiator_id end;

  -- Other player hasn't bid yet: nudge them and stop here.
  if not exists (select 1 from public.bid_war_bids where war_id = p_war and user_id = v_other) then
    insert into public.notifications (user_id, actor_id, type, data)
    select v_other, v_me, 'bid_war_turn',
           jsonb_build_object('username', coalesce(p.username, 'someone'),
                              'avatar_url', coalesce(p.avatar_url, ''),
                              'war_id', p_war)
    from public.profiles p where p.id = v_me;
    return v_war;
  end if;

  -- Both bids are in. Settle it.
  select bids into v_a from public.bid_war_bids
    where war_id = p_war and user_id = v_war.initiator_id;
  select bids into v_b from public.bid_war_bids
    where war_id = p_war and user_id = v_war.opponent_id;

  for r in select value from jsonb_array_elements(v_war.records) loop
    v_key := r->>'album_id';
    select value into v_val from public.bid_war_values
      where war_id = p_war and album_id = v_key;
    v_val   := coalesce(v_val, 0);
    v_bid_a := coalesce((v_a->>v_key)::numeric, 0);
    v_bid_b := coalesce((v_b->>v_key)::numeric, 0);

    -- Equal bids: the record goes to nobody. Cleaner than a coin flip, and
    -- it means a tie is a decision both players can reason about up front.
    -- guess: the closer guess takes the record and the war counts records won.
    -- Otherwise the sealed-bid rule (higher bid takes the record's value).
    -- Either way an exact tie takes nothing.
    v_side := case when v_war.mode = 'guess' then
                     case when abs(v_bid_a - v_val) < abs(v_bid_b - v_val) then 'a'
                          when abs(v_bid_b - v_val) < abs(v_bid_a - v_val) then 'b' end
                   else
                     case when v_bid_a > v_bid_b then 'a'
                          when v_bid_b > v_bid_a then 'b' end
                   end;
    if    v_side = 'a' then v_ta := v_ta + case when v_war.mode = 'guess' then 1 else v_val end;
    elsif v_side = 'b' then v_tb := v_tb + case when v_war.mode = 'guess' then 1 else v_val end;
    end if;

    v_records := v_records || jsonb_build_array(
      r || jsonb_build_object(
        'value',         v_val,
        'bid_initiator', v_bid_a,
        'bid_opponent',  v_bid_b,
        'won_by', case v_side when 'a' then v_war.initiator_id
                              when 'b' then v_war.opponent_id
                              else null end)
    );
  end loop;

  v_winner := case when v_ta > v_tb then v_war.initiator_id
                   when v_tb > v_ta then v_war.opponent_id
                   else null end;

  update public.bid_wars set
    status          = 'resolved',
    records         = v_records,
    initiator_total = v_ta,
    opponent_total  = v_tb,
    winner_id       = v_winner,
    resolved_at     = now()
  where id = p_war
  returning * into v_war;

  -- Discs are awarded here rather than in the browser, so a Bid War payout
  -- is the one part of the economy a client cannot invent. A loss still pays
  -- something: turning up should never be worth nothing.
  --
  -- Through war_award(), which applies the daily cap. A war cannot be forged
  -- but it CAN be manufactured, and at these amounts that is the whole risk —
  -- see the header. The awards are applied in uuid order so two wars between
  -- the same pair settling at once cannot deadlock on each other's profiles.
  if v_winner is null then
    v_pay_a := 1500; v_pay_b := 1500;
  elsif v_winner = v_war.initiator_id then
    v_pay_a := 3000; v_pay_b := 800;
  else
    v_pay_a := 800;  v_pay_b := 3000;
  end if;

  if v_war.initiator_id < v_war.opponent_id then
    v_paid_a := public.war_award(v_war.initiator_id, v_pay_a);
    v_paid_b := public.war_award(v_war.opponent_id,  v_pay_b);
  else
    v_paid_b := public.war_award(v_war.opponent_id,  v_pay_b);
    v_paid_a := public.war_award(v_war.initiator_id, v_pay_a);
  end if;

  -- What was actually paid, stored on the war. The client used to hardcode
  -- 30/15/8 and print it next to a balance it had not checked; with a cap that
  -- is not merely brittle, it is wrong every time somebody is capped. Same
  -- lesson as login_last_date: the server returns the field, the client does
  -- not infer it.
  update public.bid_wars set
    initiator_award = v_paid_a,
    opponent_award  = v_paid_b
  where id = p_war
  returning * into v_war;

  insert into public.notifications (user_id, actor_id, type, data)
  select t.uid, t.foe, 'bid_war_result',
         jsonb_build_object('username', coalesce(p.username, 'someone'),
                            'avatar_url', coalesce(p.avatar_url, ''),
                            'war_id', p_war,
                            'outcome', case when v_winner is null then 'draw'
                                            when v_winner = t.uid then 'won'
                                            else 'lost' end)
  from (values (v_war.initiator_id, v_war.opponent_id),
               (v_war.opponent_id,  v_war.initiator_id)) as t(uid, foe)
  join public.profiles p on p.id = t.foe;

  return v_war;
end;
$function$
;

revoke all on function public.bid_war_create_from(uuid, uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.bid_war_create_from(uuid, uuid, jsonb, text) to service_role;
revoke all on function public.bid_war_submit(uuid, jsonb) from public, anon;
grant execute on function public.bid_war_submit(uuid, jsonb) to authenticated;

do $$
declare v_src text;
begin
  select prosrc into v_src from pg_proc where proname = 'bid_war_submit';
  if v_src not like '%public.war_award(%' then raise exception 'bid_war_submit lost the capped award'; end if;
  if v_src not like '%v_war.mode = ''guess''%' then raise exception 'bid_war_submit has no guess branch'; end if;
end $$;
