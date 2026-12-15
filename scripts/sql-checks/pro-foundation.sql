-- LAB ONLY (needs supabase/lab/pro-mock.sql). Rolled back; proves the Pro pins.
-- supabase db query --linked --project-ref obqwjntjlyuawmybkddm -f scripts/sql-checks/pro-foundation.sql
begin;
create temp table r(step text, v text) on commit drop;
grant all on r to authenticated;
-- 20261215120000 revoked the mock from clients (Pro is archived); this rolled-back check re-grants it.
grant execute on function public.pro_mock_set(boolean, integer) to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id::text from public.profiles limit 1), 'role','authenticated')::text, true);
set local role authenticated;
update public.profiles set pro_look = '{"bg":"grooves"}', pro_until = now() + interval '9 years' where id = auth.uid();
insert into r select '1 free user cannot equip or self-grant', coalesce(pro_look::text,'null') || ' / ' || coalesce(pro_until::text,'null') from public.profiles where id = auth.uid();
insert into r select '2 mock grant', public.pro_mock_set(true, 30) ->> 'pro';
update public.profiles set pro_look = '{"bg":"grooves"}' where id = auth.uid();
insert into r select '3 pro user equips', pro_look::text || ' / until>now ' || (pro_until > now())::text from public.profiles where id = auth.uid();
insert into r select '4 cannot extend own pro_until', 'n/a';
update public.profiles set pro_until = now() + interval '9 years' where id = auth.uid();
insert into r select '4b pro_until <= 31 days', (pro_until < now() + interval '31 days')::text from public.profiles where id = auth.uid();
insert into r select '5 mock end', public.pro_mock_set(false) ->> 'pro';
insert into r select '6 look cleared on end', coalesce(pro_look::text,'null') from public.profiles where id = auth.uid();
insert into r select '7 can read own entitlement', count(*)::text from public.pro_entitlements;
reset role;
select string_agg(step || ': ' || v, ' | ' order by step) as result from r;
rollback;
