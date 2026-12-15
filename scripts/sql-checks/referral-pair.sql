-- 20261215160000: a reverse redemption is refused; a first redemption still pays both.
-- Rolled back. Migration: supabase/migrations/20261215160000_referral_pair_paid_once.sql (applied to Lab;
-- not on prod). Run after applying, or with it prepended in one transaction.
begin;
do $$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); ca text; cb text; j jsonb;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ref-a@test.invalid', now()),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ref-b@test.invalid', now());
  insert into public.profiles (id, username) values (a, 'ref_a'), (b, 'ref_b') on conflict (id) do nothing;
  set local role authenticated;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.referral_my_code(); select public.referral_state() ->> 'code' into ca;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.referral_my_code(); select public.referral_state() ->> 'code' into cb;
  j := public.referral_redeem(ca);
  if j ->> 'reason' <> 'paid' then raise exception 'first redemption: % code=%', j ->> 'reason', coalesce(ca, 'NULL'); end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  j := public.referral_redeem(cb);
  if j ->> 'reason' <> 'mutual' then raise exception 'reverse redemption: %', j; end if;
end $$;
select 'referral-pair: all checks passed' as result;
rollback;
