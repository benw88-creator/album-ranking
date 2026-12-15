-- 20261215180000: a minor band cannot be self-changed; 13-17 starts friends-only. Rolled back.
begin;
do $$
declare a uuid := gen_random_uuid(); b text; v text;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at, raw_user_meta_data) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'age-a@test.invalid', now(), '{}');
  insert into public.profiles (id, username) values (a, 'age_a') on conflict (id) do nothing;
  update public.profiles set ratings_visibility = 'public' where id = a;
  update auth.users set raw_user_meta_data = '{"age_band":"13-17"}' where id = a;
  update auth.users set raw_user_meta_data = '{"age_band":"adult"}' where id = a;
  select raw_user_meta_data ->> 'age_band' into b from auth.users where id = a;
  select ratings_visibility into v from public.profiles where id = a;
  if b is distinct from '13-17' then raise exception 'band changed to %', b; end if;
  if v is distinct from 'friends' then raise exception 'visibility %', v; end if;
  perform set_config('vinall.age_admin', 'on', true);   -- admin correction
  update auth.users set raw_user_meta_data = '{"age_band":"adult"}' where id = a;
  select raw_user_meta_data ->> 'age_band' into b from auth.users where id = a;
  if b is distinct from 'adult' then raise exception 'admin correction blocked'; end if;
end $$;
select 'age-band: all checks passed' as result;
rollback;
