-- VINALL Pro: the entitlement foundation (LAB ONLY until Pro ships in a
-- later iOS version — see VINALL_PRO_MONETISATION_STRATEGY.md §9.2).
--
-- pro_entitlements is server-owned: read your own row, no client write
-- policy at all (guarded below). The real writer will be a RevenueCat
-- webhook (a Supabase Edge Function, service role). In the Lab only,
-- supabase/lab/pro-mock.sql adds pro_mock_set() so the UI can be tested
-- without payments. That file must never run on production.
--
-- profiles.pro_until is a pinned COPY so other people's clients can tell a
-- profile wears Pro looks without reading anybody's entitlement row.
-- profiles.pro_look is the equipped Pro cosmetic set; equipping one is a
-- client write the trigger reverts unless is_pro() — the same arrangement
-- that stops unowned themes.
-- Idempotent throughout.

create table if not exists public.pro_entitlements (
  user_id uuid primary key references auth.users(id) on delete cascade,
  product text not null,
  status text not null check (status in ('active', 'grace', 'expired', 'refunded', 'revoked')),
  expires_at timestamptz,
  will_renew boolean not null default false,
  original_transaction_id text,
  environment text not null default 'production',
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.pro_entitlements enable row level security;
drop policy if exists pro_entitlements_read_own on public.pro_entitlements;
create policy pro_entitlements_read_own on public.pro_entitlements
  for select to authenticated using (user_id = (select auth.uid()));

-- NULL in, false out: an anonymous caller is never Pro (trap 8).
create or replace function public.is_pro(p_user uuid)
returns boolean language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce((select e.status in ('active', 'grace') and coalesce(e.expires_at > now(), false)
                   from public.pro_entitlements e where e.user_id = p_user), false)
$$;
revoke all on function public.is_pro(uuid) from public;
grant execute on function public.is_pro(uuid) to authenticated, service_role;

create or replace function public.pro_state()
returns jsonb language sql stable security definer set search_path = public, pg_temp as $$
  select jsonb_build_object(
    'pro', public.is_pro(auth.uid()),
    'status', e.status, 'product', e.product, 'expires_at', e.expires_at,
    'will_renew', e.will_renew, 'environment', e.environment, 'since', e.started_at)
  from (select 1) one left join public.pro_entitlements e on e.user_id = auth.uid()
$$;
revoke all on function public.pro_state() from public;
grant execute on function public.pro_state() to authenticated;

alter table public.profiles add column if not exists pro_until timestamptz;
alter table public.profiles add column if not exists pro_look jsonb;

create or replace function public.pin_pro_profile() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  -- current_user, never the JWT: see "The pin trigger's escape hatch".
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.pro_until := null;
      new.pro_look := null;
    else
      new.pro_until := old.pro_until;
      -- Taking a Pro look off is always allowed; putting one on needs Pro.
      if new.pro_look is distinct from old.pro_look and new.pro_look is not null
         and (jsonb_typeof(new.pro_look) <> 'object' or not public.is_pro(new.id)) then
        new.pro_look := old.pro_look;
      end if;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists pin_pro_profile_trg on public.profiles;
create trigger pin_pro_profile_trg before insert or update on public.profiles
  for each row execute function public.pin_pro_profile();

-- Guards: the entitlement table must never be client-writable.
do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'pro_entitlements' and cmd <> 'SELECT') then
    raise exception 'pro_entitlements must have no write policy';
  end if;
  if has_table_privilege('anon', 'public.pro_entitlements', 'select') and exists (
       select 1 from pg_policies where tablename = 'pro_entitlements' and 'anon' = any(roles)) then
    raise exception 'pro_entitlements must not be readable by anon';
  end if;
end $$;
