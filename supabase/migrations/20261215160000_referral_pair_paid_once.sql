-- Applied to Lab 2026-12-15 with owner approval (history repaired). Not on prod.
-- referral_redeem: refuse a code whose owner already redeemed yours (reason 'mutual').
-- Otherwise identical to 20261211120000_referral_codes_v2. Idempotent; no rows change.
-- Rollback: re-run referral_redeem from 20261211120000_referral_codes_v2.sql.
begin;
create or replace function public.referral_redeem(p_code text)
returns jsonb language plpgsql security definer
set search_path = public, pg_temp as $$
declare
  v_me    uuid := auth.uid();
  v_spec  jsonb := public.referral_spec();
  v_award bigint := (v_spec ->> 'award')::bigint;
  v_max   int := (v_spec ->> 'max_redeem')::int;
  r       record;
  v_paid  int;
  v_owner_award bigint;
  v_discs bigint;
  v_name  text;
  v_used  int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into r from public.referral_resolve(v_me, p_code);
  if r.owner is null then return jsonb_build_object('ok', false, 'reason', r.reason); end if;

  -- Both rows locked, lowest id first, then every count re-read under the lock.
  perform 1 from public.profiles where id in (v_me, r.owner) order by id for update;

  v_used := public.referral_used(v_me);
  if v_used >= v_max then return jsonb_build_object('ok', false, 'reason', 'limit'); end if;
  if exists (select 1 from public.referral_redemptions where redeemer_id = v_me and owner_id = r.owner) then
    return jsonb_build_object('ok', false, 'reason', 'already');
  end if;
  -- 2026-12-15: a pair is paid once. Without this, A redeeming B and B redeeming A
  -- paid each side twice, and a ring of 11 accounts took ~500k Discs each.
  if exists (select 1 from public.referral_redemptions where redeemer_id = r.owner and owner_id = v_me) then
    return jsonb_build_object('ok', false, 'reason', 'mutual');
  end if;

  select (select count(*) from public.referral_redemptions where owner_id = r.owner and owner_award > 0)::int
       + coalesce((select referral_paid_count from public.profiles where id = r.owner), 0)
    into v_paid;
  v_owner_award := case when v_paid < (v_spec ->> 'max_paid')::int then v_award else 0 end;

  insert into public.referral_redemptions (redeemer_id, owner_id, code, redeemer_award, owner_award)
  values (v_me, r.owner, upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')), v_award, v_owner_award);

  if v_owner_award > 0 then
    update public.profiles set discs = coalesce(discs, 0) + v_owner_award where id = r.owner;
  end if;
  update public.profiles set discs = coalesce(discs, 0) + v_award where id = v_me returning discs into v_discs;
  select username into v_name from public.profiles where id = r.owner;

  return jsonb_build_object('ok', true, 'reason', 'paid', 'award', v_award,
    'owner_paid', v_owner_award > 0, 'username', v_name, 'discs', v_discs,
    'used', v_used + 1, 'left', v_max - v_used - 1);
end $$;
revoke all on function public.referral_redeem(text) from public, anon;
grant execute on function public.referral_redeem(text) to authenticated;
commit;
