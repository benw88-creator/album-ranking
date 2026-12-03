-- Rolled-back check for 20261203120000_album_listens.sql. Run on a DB that has it:
--   supabase db query --linked -f scripts/sql-checks/album-listens.sql
begin;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); n int; ok boolean := false;
begin
  insert into auth.users (id, instance_id, aud, role, email) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', a || '@t.test'),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', b || '@t.test');
  update public.profiles set ratings_visibility = 'private' where id = a;
  insert into public.album_listens (user_id, album_id, name, artist) values (a, 'x1', 'Blonde', 'Frank Ocean');
  -- as user b, a private profile's listens are invisible; as a, visible
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.album_listens where user_id = a;
  if n <> 0 then raise exception 'private listens leaked'; end if;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.album_listens where user_id = a;
  if n <> 1 then raise exception 'owner cannot read own listens'; end if;
  begin insert into public.album_listens (user_id, album_id, name) values (b, 'x2', 'forged'); exception when others then ok := true; end;
  if not ok then raise exception 'could insert as another user'; end if;
  reset role;
  -- gate: unrated + listened passes the rating check (fails later on funds/profile, not on rating)
  begin
    perform public.collection_buy_from(a, 'x1', 'Blonde', 'Frank Ocean', null, 999999999999);
  exception when others then
    if sqlerrm like 'Rate or mark%' then raise exception 'gate rejected a listened record'; end if;
  end;
  begin
    perform public.collection_buy_from(a, 'x9', 'Nope', 'Nobody', null, 1);
    raise exception 'gate allowed an unlistened record';
  exception when others then
    if sqlerrm not like 'Rate or mark%' then raise; end if;
  end;
end $$;
select 'album-listens ok' as result;
rollback;
