-- 20261215190000_cosmetic_choice_rewards: day-7 picks, claim validation, all-owned fallback, Spin.
-- Rolled back: nothing persists.
begin;
do $$
declare a uuid := gen_random_uuid(); j jsonb; ok boolean; d0 bigint;
begin
  insert into auth.users (id, instance_id, aud, role, email, created_at) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'cc-a@test.invalid', now());
  insert into public.profiles (id, username) values (a, 'cc_a') on conflict (id) do nothing;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- Week one, day 7: a pick (plus virji), no Discs, no album.
  update public.profiles set login_streak = 6, login_last_date = current_date - 1 where id = a;
  set local role authenticated;
  j := public.wallet_daily_login();
  if j #>> '{granted,kind}' <> 'choice' or (j ->> 'cosmetic_picks')::int <> 1 or j ? 'album_pick' then raise exception 'day 7 week 1: %', j; end if;
  -- The client cannot mint picks.
  update public.profiles set cosmetic_picks = 50 where id = a;
  reset role;
  if (select cosmetic_picks from public.profiles where id = a) <> 1 then raise exception 'client wrote cosmetic_picks'; end if;
  set local role authenticated;

  -- Claims: free items, owned items and Discs-instead refused while something is eligible.
  ok := false; begin perform public.cosmetic_choice_claim('theme', 'classic'); exception when others then ok := true; end;
  if not ok then raise exception 'free item claimable'; end if;
  ok := false; begin perform public.cosmetic_choice_claim(null, null); exception when others then ok := true; end;
  if not ok then raise exception 'Discs taken while cosmetics remain'; end if;
  ok := false; begin perform public.cosmetic_choice_claim('theme', 'vhs'); exception when others then ok := true; end;
  if not ok then raise exception 'retired theme claimable'; end if;
  ok := false; begin perform public.cosmetic_choice_claim('boost', 'freeze'); exception when others then ok := true; end;
  if not ok then raise exception 'boost claimable'; end if;
  j := public.cosmetic_choice_claim('tag', 'profit');
  if (j ->> 'cosmetic_picks')::int <> 0 or not ('profit' = any(array(select jsonb_array_elements_text(j -> 'owned_tags')))) then raise exception 'claim: %', j; end if;
  ok := false; begin perform public.cosmetic_choice_claim('tag', 'profit'); exception when others then ok := true; end;
  if not ok then raise exception 'second claim paid'; end if;

  -- Week two, day 7: a pick again.
  reset role;
  update public.profiles set login_streak = 13, login_last_date = current_date - 1 where id = a;
  set local role authenticated;
  j := public.wallet_daily_login();
  if j #>> '{granted,kind}' <> 'choice' or (j ->> 'cosmetic_picks')::int <> 1 then raise exception 'day 7 week 2: %', j; end if;

  -- Everything owned: day 7 pays 30,000; a held pick converts to 30,000.
  reset role;
  update public.profiles p set login_streak = 20, login_last_date = current_date - 1,
    owned_themes  = array(select key from public.shop_items where kind = 'theme' and public.theme_look(key) = key),
    owned_banners = array(select key from public.shop_items where kind = 'banner'),
    owned_tags    = array(select key from public.shop_items where kind = 'tag'),
    owned_flairs  = array(select key from public.shop_items where kind = 'flair'),
    owned_frames  = array(select key from public.shop_items where kind = 'frame') where id = a;
  select discs into d0 from public.profiles where id = a;
  set local role authenticated;
  j := public.wallet_daily_login();
  if j #>> '{granted,kind}' <> 'discs' or (j ->> 'earned')::int <> 30000 then raise exception 'all owned day 7: %', j; end if;
  j := public.cosmetic_choice_claim(null, null);
  if (j ->> 'discs_added')::int <> 30000 or (j ->> 'cosmetic_picks')::int <> 0 then raise exception 'pick to Discs: %', j; end if;
  reset role;

  -- Spin: no album prizes, same weights.
  if exists (select 1 from public.spin_items where kind = 'picks') then raise exception 'album prize in Spin'; end if;
  if (select weight from public.spin_items where key = 'd_20k') <> 25 or (select weight from public.spin_items where key = 'd_75k') <> 3
     or (select sum(weight) from public.spin_items) <> 1000 then raise exception 'spin weights'; end if;
end $$;
select 'cosmetic-choice: all checks passed' as result;
rollback;
