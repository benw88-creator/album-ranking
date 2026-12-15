-- Native push, notify prefs, score_beaten, reach_paid, OG self-heal, Top Critic.
-- Run inside a transaction that is rolled back: nothing persists.
--   supabase db query --linked --project-ref <LAB> -f scripts/sql-checks/native-push.sql
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  tok text := repeat('ab', 32); k int; i int;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'np-a@test.invalid', now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'np-b@test.invalid', now()),
    (c, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'np-c@test.invalid', now());
  insert into public.profiles (id, username) values (a, 'np_a'), (b, 'np_b'), (c, 'np_c');

  -- Devices: the latest registrant owns the token; bad input is refused.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.push_device_register(tok, 'sandbox', 'xyz.wildcrate.vinall.lab', 'Europe/London');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.push_device_register(upper(tok), 'production', 'xyz.wildcrate.vinall', 'Not/AZone');
  select count(*) into k from public.push_devices where token = tok and user_id = b and env = 'production' and tz = 'Europe/London';
  if k <> 1 then raise exception 'device take-over failed'; end if;
  begin perform public.push_device_register('nothex', 'sandbox', 'xyz.wildcrate.vinall.lab', ''); raise exception 'bad token accepted';
  exception when others then if sqlerrm = 'bad token accepted' then raise; end if; end;
  begin perform public.push_device_register(tok, 'sandbox', 'com.evil.app', ''); raise exception 'bad bundle accepted';
  exception when others then if sqlerrm = 'bad bundle accepted' then raise; end if; end;
  -- A forget from somebody else does nothing; from the owner it removes.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.push_device_forget(tok);
  if not exists (select 1 from public.push_devices where token = tok) then raise exception 'non-owner forget removed a device'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.push_device_forget(tok);
  if exists (select 1 from public.push_devices where token = tok) then raise exception 'owner forget failed'; end if;

  -- score_beaten: a follows c, b does not. c passes both.
  insert into public.follows (follower_id, following_id) values (a, c);
  insert into public.game_bests (game, mode, user_id, score, elapsed_ms) values
    ('blitz', 'solo', a, 1000, 50000), ('blitz', 'solo', b, 900, 50000), ('blitz', 'solo', c, 500, 50000);
  update public.game_bests set score = 2000 where game = 'blitz' and mode = 'solo' and user_id = c;
  select count(*) into k from public.notifications where type = 'score_beaten' and user_id = a and actor_id = c
     and (data ->> 'yours')::int = 1000 and (data ->> 'score')::int = 2000 and data ->> 'username' = 'np_c';
  if k <> 1 then raise exception 'score_beaten not sent to a follower (%)', k; end if;
  if exists (select 1 from public.notifications where type = 'score_beaten' and user_id = b) then
    raise exception 'score_beaten sent to a non-follower';
  end if;
  -- Same game again within the day: no second notification.
  update public.game_bests set score = 1500 where game = 'blitz' and mode = 'solo' and user_id = a;
  update public.game_bests set score = 3000 where game = 'blitz' and mode = 'solo' and user_id = c;
  select count(*) into k from public.notifications where type = 'score_beaten' and user_id = a;
  if k <> 1 then raise exception 'score_beaten not capped per game per day (%)', k; end if;
  -- A block silences it.
  insert into public.game_bests (game, mode, user_id, score, elapsed_ms) values ('drop', 'daily', a, 3000, 50000);
  insert into public.blocks (blocker_id, blocked_id) values (a, c);
  insert into public.game_bests (game, mode, user_id, score, elapsed_ms) values ('drop', 'daily', c, 4000, 50000);
  if exists (select 1 from public.notifications where type = 'score_beaten' and user_id = a and data ->> 'game' = 'drop') then
    raise exception 'score_beaten crossed a block';
  end if;

  -- OG self-heal: an account the signup trigger missed gets a number once.
  delete from public.og_numbers where user_id = b;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.og_ensure() is null then raise exception 'og_ensure assigned nothing'; end if;
  k := public.og_ensure();
  if (select count(*) from public.og_numbers where user_id = b) <> 1 or k is distinct from (select o.n from public.og_numbers o where o.user_id = b) then
    raise exception 'og_ensure not idempotent';
  end if;
  if (select og_number from public.profiles where id = b) is distinct from k then raise exception 'og_ensure did not pin the profile'; end if;

  -- Top Critic: 100 identical scores on one day do not qualify; a spread over 14 days does.
  for i in 1..110 loop
    insert into public.ratings (user_id, kind, item_id, data, updated_at)
    values (b, 'album', 'np' || i, jsonb_build_object('score', 50), now());
  end loop;
  if public.critic_qualifies(b) then raise exception 'flat one-day ratings qualified'; end if;
  update public.ratings set data = jsonb_build_object('score', 30 + (substr(item_id, 3)::int % 60)),
         updated_at = now() - ((substr(item_id, 3)::int % 20) || ' days')::interval
   where user_id = b and kind = 'album';
  if not public.critic_qualifies(b) then raise exception 'a real critic did not qualify'; end if;
  if not public.critic_check() then raise exception 'critic_check did not award'; end if;
  if not exists (select 1 from public.profiles where id = b and badges ? 'critic') then raise exception 'critic badge not stored'; end if;
  if (select count(*) from public.notifications where user_id = b and type = 'badge') <> 1 then raise exception 'critic not announced once'; end if;
  perform public.critic_check();
  if (select count(*) from public.notifications where user_id = b and type = 'badge') <> 1 then raise exception 'critic announced twice'; end if;
  -- A client cannot remove or add it by profile update.
  perform set_config('role', 'authenticated', true);
  update public.profiles set badges = '[]'::jsonb where id = b;
  perform set_config('role', 'postgres', true);
  if not exists (select 1 from public.profiles where id = b and badges ? 'critic') then raise exception 'client removed critic'; end if;

  -- Prefs: own row only.
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.notify_prefs (user_id, off) values (a, '{scores}');

  -- Deletion takes devices and prefs.
  perform public.push_device_register(tok, 'sandbox', 'xyz.wildcrate.vinall.lab', 'Europe/London');
  perform public.delete_my_data();
  if exists (select 1 from public.push_devices where user_id = a) or exists (select 1 from public.notify_prefs where user_id = a) then
    raise exception 'delete_my_data left devices or prefs';
  end if;
  raise notice 'native-push: ok';
end $$;
select 'native-push: ok' as result;
rollback;
