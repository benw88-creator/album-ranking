-- PREPARED 2026-12-15, NOT APPLIED (owner approval). Same file for Lab and prod.
-- Age safety enforced by the database, not only the app (Children's Code std 7):
--  1. A user cannot change their own age_band once it is under13 or 13-17 (auth.updateUser
--     edits user_metadata freely; a minor could self-promote to adult). An admin corrects with
--     `set local vinall.age_admin = 'on'` in the same transaction.
--  2. When age_band becomes 13-17, a public profile switches to friends-only ratings.
-- Rollback: drop trigger age_band_guard_trg on auth.users; drop function public.age_band_guard();
begin;
create or replace function public.age_band_guard() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare o text := old.raw_user_meta_data ->> 'age_band'; n text := new.raw_user_meta_data ->> 'age_band';
begin
  if o in ('under13', '13-17') and n is distinct from o and coalesce(current_setting('vinall.age_admin', true), '') <> 'on' then
    new.raw_user_meta_data := jsonb_set(coalesce(new.raw_user_meta_data, '{}'::jsonb), '{age_band}', to_jsonb(o));
    n := o;
  end if;
  if n = '13-17' and o is distinct from '13-17' then
    update public.profiles set ratings_visibility = 'friends'
     where id = new.id and coalesce(ratings_visibility, 'public') = 'public';
  end if;
  return new;
end $$;
revoke all on function public.age_band_guard() from public, anon, authenticated;
drop trigger if exists age_band_guard_trg on auth.users;
create trigger age_band_guard_trg before update of raw_user_meta_data on auth.users
  for each row execute function public.age_band_guard();
commit;
