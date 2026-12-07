-- Rolled-back check for 20261117120000_challenge_respects_blocks.sql (applies it
-- inside the transaction, with throwaway users). Run on LAB:
--   supabase db query --linked --project-ref cqfxyebejpkyhswolrwi -f scripts/sql-checks/challenge-blocks.sql
begin;
-- VINALL 1.1 (2026-11-17): a challenge cannot reach somebody who blocked you.
--
-- bid_war_create_from (service role, via /api/bid-war-create) and blitz_create
-- both accept any opponent id and insert a challenge notification from inside
-- a SECURITY DEFINER function, so the client-notification guard (which checks
-- blocks) never sees it. Somebody blocked could re-challenge, and push, the
-- person who blocked them as often as they liked.
--
-- One BEFORE INSERT trigger on each match table, checking blocks in both
-- directions against the row's own two ids. Deliberately NOT can_message():
-- that reads auth.uid(), which is NULL inside the service-role Bid War route,
-- so it would refuse every war. Both tables have initiator_id and opponent_id,
-- so sharing one function is safe (the trap in 20261029200000 was a shared
-- trigger naming a column only one table had).
--
-- Idempotent. No existing row is touched; a refused insert raises, which the
-- route and blitz_create already surface as an error.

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

drop trigger if exists refuse_blocked_challenge on public.bid_wars;
create trigger refuse_blocked_challenge before insert on public.bid_wars
  for each row execute function public.refuse_blocked_challenge();

drop trigger if exists refuse_blocked_challenge on public.blitz_matches;
create trigger refuse_blocked_challenge before insert on public.blitz_matches
  for each row execute function public.refuse_blocked_challenge();
do $$
declare a uuid; b uuid; c uuid; ok boolean;
begin
  a := gen_random_uuid(); b := gen_random_uuid(); c := gen_random_uuid();
  insert into auth.users(id, aud, role, email, created_at, updated_at) values (a,'authenticated','authenticated','t1-'||a||'@example.test',now(),now()),(b,'authenticated','authenticated','t2-'||b||'@example.test',now(),now()),(c,'authenticated','authenticated','t3-'||c||'@example.test',now(),now());
  insert into public.blocks(blocker_id, blocked_id) values (b, a) on conflict do nothing;
  begin
    insert into public.blitz_matches(initiator_id, opponent_id) values (a, b);
    raise exception 'FAIL: blocked blitz challenge was accepted';
  exception when insufficient_privilege then raise notice 'ok: blocked blitz refused';
  end;
  begin
    insert into public.bid_wars(initiator_id, opponent_id, records) values (b, a, '[]'::jsonb);
    raise exception 'FAIL: blocked bid war (other direction) was accepted';
  exception when insufficient_privilege then raise notice 'ok: blocked bid war refused, both directions';
  end;
  insert into public.blitz_matches(initiator_id, opponent_id) values (a, c);
  raise notice 'ok: unblocked challenge still allowed';
end $$;
select 'challenge-blocks check passed' as result;
rollback;
