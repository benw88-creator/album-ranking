-- LAB ONLY. Never run on production (ref cqfxyebejpkyhswolrwi).
-- A mock VINALL Pro entitlement so the Pro UI can be built and tested with
-- no payments. Grants or ends Pro for the CALLER only, marked
-- environment = 'lab-mock'. Production gets its entitlements from the
-- RevenueCat webhook instead, and has no such function.
-- Apply ONLY with: supabase db query --linked --project-ref cqfxyebejpkyhswolrwi -f supabase/lab/pro-mock.sql
-- (SQL cannot reliably tell which project it is in, so the guard is the command.)

create or replace function public.pro_mock_set(p_on boolean, p_days integer default 365)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v_me uuid := auth.uid(); v_until timestamptz;
begin
  if v_me is null then raise exception 'sign in first'; end if;
  v_until := case when p_on then now() + make_interval(days => greatest(1, least(p_days, 366))) else now() end;
  insert into public.pro_entitlements (user_id, product, status, expires_at, will_renew, environment, updated_at)
  values (v_me, 'vinall_pro_annual_mock', case when p_on then 'active' else 'expired' end, v_until, p_on, 'lab-mock', now())
  on conflict (user_id) do update set status = excluded.status, expires_at = excluded.expires_at,
    will_renew = excluded.will_renew, environment = 'lab-mock', updated_at = now(),
    started_at = case when public.pro_entitlements.status in ('active', 'grace') then public.pro_entitlements.started_at else now() end;
  update public.profiles set pro_until = case when p_on then v_until else null end,
    pro_look = case when p_on then pro_look else null end where id = v_me;
  return public.pro_state();
end $$;
revoke all on function public.pro_mock_set(boolean, integer) from public;
grant execute on function public.pro_mock_set(boolean, integer) to authenticated;
