-- Rolled-back check for 20261213120000_arcade_friend_challenges.sql, with
-- throwaway users (never committed). Run on LAB after the migration is applied:
--   scripts/sb-lab.sh db query --linked -f scripts/sql-checks/arcade-challenges.sql
-- Covers: friends only, self/non-friend/blocked refused, a third party cannot
-- read/start/submit, no table access, one-shot start, idempotent submit,
-- server-side scoring (Tracklist pool from the deck, Song Rush replay),
-- hidden opponent score, ties, decline, expiry forfeit, Higher or Lower daily
-- runs, anon has no execute, boards friends only.
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  r jsonb; id1 uuid; id2 uuid; id3 uuid; id4 uuid; id5 uuid; ok boolean;
  tl jsonb := '{"pool":20,"r":[{"n":"A","t":["1","2"]},{"n":"B","t":["1"]},{"n":"C","t":["1"]},{"n":"D","t":["1"]},{"n":"E","t":["1"]}],"art":"https://x"}';
  sr jsonb;
  hl jsonb := '{"c":[{"n":"a","a":"x","v":10},{"n":"b","a":"x","v":20},{"n":"c","a":"x","v":30},{"n":"d","a":"x","v":40},{"n":"e","a":"x","v":50},{"n":"f","a":"x","v":60}]}';
begin
  select jsonb_build_object('s', jsonb_agg('song ' || g)) into sr from generate_series(1, 40) g;
  insert into auth.users(id, aud, role, email, created_at, updated_at) values
    (a,'authenticated','authenticated','ac1-'||a||'@example.test',now(),now()),
    (b,'authenticated','authenticated','ac2-'||b||'@example.test',now(),now()),
    (c,'authenticated','authenticated','ac3-'||c||'@example.test',now(),now());
  insert into public.profiles(id, username) values (a, 'ac_a_'||left(a::text,6)), (b, 'ac_b_'||left(b::text,6)), (c, 'ac_c_'||left(c::text,6)) on conflict (id) do nothing;
  insert into public.follows(follower_id, following_id) values (a,b),(b,a),(a,c);

  -- ---------------------------------------------------------------- as A
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.arcade_challenge_create('tracklist', c, 'Artist', tl);
  if r->>'error' <> 'not_friends' then raise exception 'FAIL one-way follow accepted: %', r; end if;
  r := public.arcade_challenge_create('tracklist', a, 'Artist', tl);
  if r->>'error' <> 'pick_someone_else' then raise exception 'FAIL self accepted: %', r; end if;
  r := public.arcade_challenge_create('tracklist', b, 'Artist', '{"pool":20,"r":[]}');
  if r->>'error' <> 'bad_deck' then raise exception 'FAIL bad deck accepted: %', r; end if;
  r := public.arcade_challenge_create('songrush', b, 'Artist', '{"s":["one","two"]}');
  if r->>'error' <> 'bad_deck' then raise exception 'FAIL short song list accepted: %', r; end if;
  r := public.arcade_challenge_create('tracklist', b, 'Artist', tl);
  id1 := (r->>'id')::uuid;
  if id1 is null then raise exception 'FAIL create: %', r; end if;
  if (public.arcade_challenge_create('tracklist', b, 'Artist', tl)->>'id')::uuid <> id1 then raise exception 'FAIL double tap made a second challenge'; end if;
  begin
    perform 1 from public.arcade_challenges limit 1;
    raise exception 'FAIL arcade_challenges readable directly';
  exception when insufficient_privilege then null; end;
  begin
    perform 1 from public.arcade_challenge_decks limit 1;
    raise exception 'FAIL decks readable directly';
  exception when insufficient_privilege then null; end;
  r := public.arcade_challenge_start(id1);
  if r->'deck' is null or r->'deck' ? 'art' then raise exception 'FAIL start deck: %', r; end if;
  if public.arcade_challenge_start(id1)->>'error' <> 'in_progress' then raise exception 'FAIL start dealt twice'; end if;
  execute 'reset role';
  update public.arcade_challenges set initiator_started_at = now() - interval '30 seconds' where id = id1;
  execute 'set local role authenticated';
  r := public.arcade_challenge_submit(id1, '{"correct":5,"ms":20000,"pool":200}');
  if (r#>>'{challenge,mine,score}')::int <= 0 then raise exception 'FAIL tracklist score: %', r; end if;
  if r#>>'{challenge,theirs,score}' is not null then raise exception 'FAIL their score visible'; end if;
  ok := (public.arcade_challenge_submit(id1, '{"correct":0,"ms":20000}')->>'duplicate')::boolean;
  if not ok then raise exception 'FAIL repeat submit not idempotent'; end if;
  if (public.arcade_challenge_list(null)->0#>>'{mine,score}')::int <= 0 then raise exception 'FAIL repeat submit overwrote'; end if;

  -- ---------------------------------------------------------------- as C (third party)
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if public.arcade_challenge_start(id1)->>'error' <> 'not_found' then raise exception 'FAIL third party started'; end if;
  if public.arcade_challenge_submit(id1, '{"correct":5}')->>'error' <> 'not_found' then raise exception 'FAIL third party submitted'; end if;
  if public.arcade_challenge_decline(id1)->>'error' <> 'not_found' then raise exception 'FAIL third party declined'; end if;
  if jsonb_array_length(public.arcade_challenge_list(null)) <> 0 then raise exception 'FAIL third party lists it'; end if;

  -- ---------------------------------------------------------------- as B: tie
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.arcade_challenge_list('tracklist')->0;
  if not (r->>'turn')::boolean or r#>>'{theirs,score}' is not null or not (r#>>'{theirs,done}')::boolean then
    raise exception 'FAIL opponent view before playing: %', r;
  end if;
  r := public.arcade_challenge_start(id1);
  execute 'reset role';
  update public.arcade_challenges set opponent_started_at = now() - interval '30 seconds' where id = id1;
  execute 'set local role authenticated';
  r := public.arcade_challenge_submit(id1, '{"correct":5,"ms":20000}');
  if r#>>'{challenge,outcome}' <> 'draw' or r#>>'{challenge,status}' <> 'resolved' then raise exception 'FAIL tie: %', r; end if;

  -- ---------------------------------------------------------------- Song Rush replay
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  id2 := (public.arcade_challenge_create('songrush', b, 'Artist', sr)->>'id')::uuid;
  perform public.arcade_challenge_start(id2);
  execute 'reset role';
  update public.arcade_challenges set initiator_started_at = now() - interval '70 seconds' where id = id2;
  execute 'set local role authenticated';
  r := public.arcade_challenge_submit(id2, '{"ev":[[0,1000],[1,2000],[2,3000]],"score":999999}');
  if (r#>>'{challenge,mine,score}')::int <> 350 then raise exception 'FAIL songrush replay: %', r; end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.arcade_challenge_start(id2);
  execute 'reset role';
  update public.arcade_challenges set opponent_started_at = now() - interval '70 seconds' where id = id2;
  execute 'set local role authenticated';
  r := public.arcade_challenge_submit(id2, '{"ev":[[0,1000],[0,2000]]}');   -- the same song twice: forged
  if (r#>>'{challenge,mine,score}')::int <> 0 or r#>>'{challenge,outcome}' <> 'lost' then raise exception 'FAIL forged songrush: %', r; end if;

  -- ---------------------------------------------------------------- decline
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  id3 := (public.arcade_challenge_create('songrush', b, 'Other', sr)->>'id')::uuid;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if public.arcade_challenge_decline(id3)#>>'{challenge,status}' <> 'declined' then raise exception 'FAIL decline'; end if;
  if public.arcade_challenge_start(id3)->>'error' <> 'declined' then raise exception 'FAIL started a declined challenge'; end if;

  -- ---------------------------------------------------------------- Higher or Lower: the day's runs
  execute 'reset role';
  update public.profiles set game_plays_date = (now() at time zone 'utc')::date, game_plays = '{"higherlower":3}' where id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  id4 := (public.arcade_challenge_create('higherlower', b, null, hl)->>'id')::uuid;
  if id4 is null then raise exception 'FAIL hl create'; end if;
  r := public.arcade_challenge_start(id4);
  -- 20261213180000: Wikipedia Searches runs are unlimited; a challenge spends no ratings run.
  if r ? 'error' or r->'deck' is null then raise exception 'FAIL hl start refused: %', r; end if;
  execute 'reset role';
  update public.arcade_challenges set initiator_started_at = now() - interval '60 seconds' where id = id4;
  execute 'set local role authenticated';
  r := public.arcade_challenge_submit(id4, '{"streak":9}');                   -- past the deck
  if (r#>>'{challenge,mine,score}')::int <> 0 then raise exception 'FAIL hl streak past the deck scored: %', r; end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  -- b has used all three Own Ratings runs today: a Wikipedia Searches challenge still starts, and spends none.
  r := public.arcade_challenge_start(id4);
  if r ? 'error' then raise exception 'FAIL hl challenge refused with ratings runs spent: %', r; end if;
  execute 'reset role';
  if (select (game_plays->>'higherlower')::int from public.profiles where id = b) <> 3 then raise exception 'FAIL hl challenge spent a ratings run'; end if;
  execute 'set local role authenticated';

  -- ---------------------------------------------------------------- expiry: one played -> forfeit
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  id5 := (public.arcade_challenge_create('tracklist', b, 'Late', tl)->>'id')::uuid;
  perform public.arcade_challenge_start(id5);
  execute 'reset role';
  update public.arcade_challenges set initiator_started_at = now() - interval '40 seconds' where id = id5;
  execute 'set local role authenticated';
  perform public.arcade_challenge_submit(id5, '{"correct":3,"ms":30000}');
  execute 'reset role';
  update public.arcade_challenges set expires_at = now() - interval '1 second' where id = id5;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if public.arcade_challenge_start(id5)->>'error' <> 'resolved' then raise exception 'FAIL expired challenge playable'; end if;
  select x into r from jsonb_array_elements(public.arcade_challenge_list('tracklist')) x where x->>'id' = id5::text;
  if r->>'outcome' <> 'lost' or (r#>>'{mine,detail,forfeit}')::boolean is not true then raise exception 'FAIL expiry forfeit: %', r; end if;

  -- ---------------------------------------------------------------- blocks
  execute 'reset role';
  insert into public.blocks(blocker_id, blocked_id) values (b, a);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if public.arcade_challenge_create('songrush', b, 'Artist', sr)->>'error' <> 'blocked' then raise exception 'FAIL blocked challenge'; end if;
  if jsonb_array_length(public.arcade_challenge_list(null)) <> 0 then raise exception 'FAIL blocked rows still listed'; end if;
  execute 'reset role';
  delete from public.blocks where blocker_id = b and blocked_id = a;

  -- ---------------------------------------------------------------- boards: friends only
  insert into public.game_bests(game, mode, artist_key, day, user_id, score, elapsed_ms) values
    ('higherlower','streams','*',-1,a,100,1000), ('higherlower','streams','*',-1,b,200,1000), ('higherlower','streams','*',-1,c,300,1000);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.game_board('higherlower', 'streams', '*', -1, false, 50);
  if exists (select 1 from jsonb_array_elements(r->'rows') x where (x->>'user_id')::uuid not in (a, b)) then
    raise exception 'FAIL board shows a non-friend (one-way follow or stranger)';
  end if;
  if (r->>'friends')::int <> 1 or (r#>>'{me,rank}')::int <> 2 then raise exception 'FAIL board friends/me: %', r; end if;
  if exists (select 1 from public.game_bests where user_id <> a) then raise exception 'FAIL game_bests readable beyond own rows'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  r := public.game_board('higherlower', 'streams', '*', -1, false, 50);
  if jsonb_array_length(r->'rows') <> 1 or (r->>'friends')::int <> 0 then raise exception 'FAIL no-friends board: %', r; end if;
  execute 'reset role';

  if has_function_privilege('anon', 'public.arcade_challenge_create(text,uuid,text,jsonb)', 'execute')
     or has_function_privilege('anon', 'public.arcade_challenge_list(text)', 'execute')
     or has_function_privilege('anon', 'public.game_board_artists(text,text,text)', 'execute')
     or has_function_privilege('authenticated', 'public._ac_expire(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public._ac_settle(uuid)', 'execute') then
    raise exception 'FAIL grants';
  end if;
  raise notice 'arcade-challenges: all checks passed';
end $$;
select 'arcade-challenges check passed' as result;
rollback;
