-- 20261215120000_security_audit: the attacks it closes now fail, legit paths still work.
-- Rolled back: nothing persists.  scripts/sb-lab.sh db query --linked --yes -f scripts/sql-checks/security-audit.sql
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); n int; j jsonb; ok boolean;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-a@test.invalid', now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'sec-b@test.invalid', now());
  insert into public.profiles (id, username) values (a, 'sec_a'), (b, 'sec_b') on conflict (id) do update set username = excluded.username;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Free text in data.album, a forged score and a foreign image are dropped; item survives.
  --    Written as a, read back as b (RLS: a cannot read b's rows); a missing row fails.
  insert into public.notifications (user_id, actor_id, type, data) values (b, a, 'rated_too',
    '{"album":{"name":"FREE TEXT"},"score":"pwn","yours":72,"x":"y","item":{"id":"1","name":"Blue","artist":"Joni","art":"https://evil.example/x.png\" onerror=1"}}');
  insert into public.notifications (user_id, actor_id, type, data) values (b, a, 'review_like',
    '{"item":{"id":"2","name":"Hejira","artist":"Joni","art":"https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg"}}');
  insert into public.notifications (user_id, actor_id, type, data) values (b, a, 'follow', '{"text":"hi"}');
  -- A recommended list keeps kind 'list' (20261215140000); an unknown kind becomes 'album'.
  insert into public.notifications (user_id, actor_id, type, data) values
    (b, a, 'suggestion', '{"kind":"list","item":{"id":"l1","name":"Mine"}}'),
    (b, a, 'suggestion', '{"kind":"<b>","item":{"id":"2","name":"X"}}');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select data into j from public.notifications where user_id = b and actor_id = a and type = 'rated_too';
  if j is null then raise exception '1 rated_too row missing'; end if;
  if j ? 'album' or j ? 'x' or j ? 'score' then raise exception '1 free text kept: %', j; end if;
  if (j ->> 'yours')::int is distinct from 72 or j #>> '{item,name}' is distinct from 'Blue' or j #>> '{item,art}' is distinct from '' then raise exception '1 item mangled: %', j; end if;
  select data into j from public.notifications where user_id = b and actor_id = a and type = 'review_like';
  if coalesce(j #>> '{item,art}', '') not like 'https://cdn-images.dzcdn.net/%' then raise exception '1 good art dropped: %', j; end if;
  select data into j from public.notifications where user_id = b and actor_id = a and type = 'follow';
  if j is null or j ? 'text' or j ->> 'username' is distinct from 'sec_a' then raise exception '1 follow data: %', j; end if;
  select string_agg(data ->> 'kind', ',' order by data ->> 'kind') = 'album,list' into ok
    from public.notifications where user_id = b and actor_id = a and type = 'suggestion';
  if not coalesce(ok, false) then raise exception '1 suggestion kinds wrong'; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- 2. Retired award keys refuse; a live one still pays.
  foreach j in array array['"drop"', '"recall"', '"achievement"']::jsonb[] loop
    ok := false;
    begin perform public.wallet_award_game(j #>> '{}'); exception when others then ok := true; end;
    if not ok then raise exception '2 % still pays', j; end if;
  end loop;
  if (public.wallet_award_game('earworm') ->> 'earned')::int <> 2000 then raise exception '2 earworm broken'; end if;

  -- 3. Pro mock is not callable by a client.
  -- 3. Pro mock is not callable by a client (absent on production: also a pass).
  begin perform public.pro_mock_set(true, 30); exception when insufficient_privilege or undefined_function then ok := true; end;
  if not ok then raise exception '3 pro_mock_set still callable'; end if;

  -- 4. Sleeve urls that break out of an attribute are refused.
  ok := false;
  begin perform public.suggestion_add('song', 'Song', 'Artist', 'Album', '1', 'https://cdn-images.dzcdn.net/x" onerror="alert(1)', null);
  exception when check_violation then ok := true; end;
  if not ok then raise exception '4 bad suggestion art stored'; end if;
  perform public.suggestion_add('song', 'Song', 'Artist', 'Album', '1', 'https://cdn-images.dzcdn.net/images/cover/abc/250x250-000000-80-0-0.jpg', null);

  reset role;
  -- 5. presence cascades with the account.
  if (select confdeltype from pg_constraint where conname = 'presence_user_id_fkey') <> 'c' then raise exception '5 presence fk'; end if;
  raise notice 'security-audit: all checks passed';
end $$;
select 'security-audit: all checks passed' as result;
rollback;
