-- ============================================================================
-- Completionist claims follow the ARTIST, not one catalogue id (1.0.2, 2026-12-12).
--
-- The bug (reproduced on Lab, owner account, Malcolm Todd): the Achievements page
-- groups a crate by folded artist name (_artistKey) and claims `comp:<one id>`,
-- preferring the numeric (Deezer) id. This function counted only ratings whose
-- data->>'artistId' was exactly that id. An artist rated across catalogues
-- (Spotify-era id, Deezer id, Apple am<digits>, or a row with no id) therefore:
--   * was refused ("Rate at least two of their albums first") or underpaid even
--     though every studio album was rated, and
--   * could be offered, and paid, a SECOND time after the catalogue moved,
--     because the earlier claim sat under the old id's key.
-- Malcolm Todd had been paid 4,000 Discs on 2026-09-14 as comp:7eKkW1zo5uzW8kUntiiBvz;
-- the page offered comp:193142737 and the server refused it.
--
-- Now, for comp:<id>:
--   1. A claim already made under this exact key answers `already` (it used to
--      fall into the count and report "rate at least two", which is false).
--   2. The artist is every folded name (public.comp_artist_fold, mirrors
--      _artistKey in index.html) on the caller's album ratings carrying <id>;
--      the group is the ratings with that id or one of those names.
--   3. If any id in the group already has a comp claim, the artist was paid:
--      `already`, with the key it was paid under. One Completionist per artist,
--      which is what the page has always shown (it groups by name).
--   4. Pay = least(distinct albums, 15) * 800, distinct by folded title
--      (public.comp_title_fold) so two editions/catalogue copies of one record
--      are one album. Unchanged rule otherwise: >= 2 needed, each rating pays
--      towards one discography (milestone_comp_items), two comp claims a UTC
--      day (limit_comp_claims_trg), advisory lock per user.
-- If no rating carries <id>, behaviour is exactly as before (nothing to count).
-- albums:<n> is unchanged apart from (1).
--
-- Lab-only so far. Idempotent (create or replace). Rollback:
--   supabase/rollback/20261212220000_comp_claim_artist_group_rollback.sql
-- Backup before applying: ~/VINALL-db-backups/2026-12-12-lab-ach-claims/
-- Check: supabase db query --linked -f scripts/sql-checks/comp-claims.sql
-- ============================================================================

-- Mirrors _artistKey() in index.html: NFD, strip combining marks, lower case,
-- drop a leading "the ", keep [a-z0-9]. '' means "no usable name" (the client
-- then falls back to the id, and so does this). scripts/comp-fold.selfcheck.mjs
-- holds the shared vectors; scripts/sql-checks/comp-claims.sql checks this side.
create or replace function public.comp_artist_fold(p text)
returns text language sql immutable parallel safe
set search_path to 'public', 'pg_temp'
as $$
  select regexp_replace(
           regexp_replace(
             lower(regexp_replace(normalize(coalesce(p, ''), NFD), '[\u0300-\u036f]', '', 'g')),
             '^the\s+', ''),
           '[^a-z0-9]+', '', 'g');
$$;

-- One album, whatever edition or catalogue copy: bracketed parts dropped,
-- accents folded, [a-z0-9] kept. Only de-duplicates the count; never decides
-- whether an album is studio (the client's studio list does that).
create or replace function public.comp_title_fold(p text)
returns text language sql immutable parallel safe
set search_path to 'public', 'pg_temp'
as $$
  select regexp_replace(
           lower(regexp_replace(
             regexp_replace(normalize(coalesce(p, ''), NFD), '[\u0300-\u036f]', '', 'g'),
             '\([^)]*\)|\[[^\]]*\]', ' ', 'g')),
           '[^a-z0-9]+', '', 'g');
$$;

create or replace function public.wallet_claim_milestone(p_key text)
returns jsonb
language plpgsql security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_n      integer;
  v_have   integer;
  v_artist text;
  v_amt    integer := 0;
  v_items  text[];
  v_names  text[];
  v_prev   public.milestone_claims;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_key is null then raise exception 'No milestone given'; end if;

  if p_key ~ '^albums:[0-9]+$' then
    v_n := split_part(p_key, ':', 2)::integer;
    v_amt := case v_n
      when 1   then 500     when 5   then 1000
      when 10  then 2500    when 25  then 6000
      when 50  then 12000   when 100 then 25000
      when 250 then 50000   when 500 then 100000
      else 0 end;
    if v_amt = 0 then raise exception 'Unknown milestone: %', p_key; end if;

    select * into v_prev from public.milestone_claims where user_id = v_me and key = p_key;
    if found then
      select * into p from public.profiles where id = v_me;
      return jsonb_build_object('ok', false, 'already', true, 'earned', 0, 'key', p_key,
                                'claimed_as', p_key, 'awarded', v_prev.awarded,
                                'discs', p.discs, 'lifetime_xp', p.lifetime_xp);
    end if;

    select count(*) into v_have
      from public.ratings where user_id = v_me and kind = 'album';
    if v_have < v_n then
      raise exception 'Not there yet — % of % albums', v_have, v_n;
    end if;

  -- Completionist. The server cannot know an artist's full discography, but it
  -- can check you have rated albums by them — and, since the artist on a rating
  -- is written by the client, that no rating pays towards two discographies.
  elsif p_key ~ '^comp:[A-Za-z0-9]+$' then
    v_artist := split_part(p_key, ':', 2);
    -- The same lock limit_comp_claims takes, held from here: two claims at once
    -- would otherwise both count the same unused ratings. Everything below,
    -- the "already" answers included, is read under it.
    perform pg_advisory_xact_lock(hashtextextended('comp_claims:' || v_me::text, 0));

    -- The artist this id names on the caller's own ratings.
    select array_agg(distinct f) into v_names
      from (select public.comp_artist_fold(r.data ->> 'artist') f
              from public.ratings r
             where r.user_id = v_me and r.kind = 'album'
               and r.data ->> 'artistId' = v_artist) x
     where f <> '';

    -- Paid already, under this key or under any other id the artist has had.
    select c.* into v_prev
      from public.milestone_claims c
     where c.user_id = v_me
       and (c.key = p_key
            or (v_names is not null and c.key in (
                  select 'comp:' || (r.data ->> 'artistId')
                    from public.ratings r
                   where r.user_id = v_me and r.kind = 'album'
                     and coalesce(r.data ->> 'artistId', '') <> ''
                     and public.comp_artist_fold(r.data ->> 'artist') = any(v_names))))
     order by (c.key = p_key) desc, c.created_at
     limit 1;
    if found then
      select * into p from public.profiles where id = v_me;
      return jsonb_build_object('ok', false, 'already', true, 'earned', 0, 'key', p_key,
                                'claimed_as', v_prev.key, 'awarded', v_prev.awarded,
                                'discs', p.discs, 'lifetime_xp', p.lifetime_xp);
    end if;

    -- Unused ratings by this artist, under any id (or none), one per album.
    select array_agg(r.item_id),
           count(distinct coalesce(nullif(public.comp_title_fold(r.data ->> 'name'), ''), r.item_id))
      into v_items, v_have
      from public.ratings r
     where r.user_id = v_me and r.kind = 'album'
       and (r.data ->> 'artistId' = v_artist
            or (v_names is not null
                and public.comp_artist_fold(r.data ->> 'artist') = any(v_names)))
       and not exists (select 1 from public.milestone_comp_items m
                        where m.user_id = v_me and m.item_id = r.item_id);
    v_have := coalesce(v_have, 0);
    if v_have < 2 then
      raise exception 'Rate at least two of their albums first';
    end if;
    v_amt := least(v_have, 15) * 800;

  else
    raise exception 'Unknown milestone: %', p_key;
  end if;

  -- One claim per milestone, forever. The primary key is the enforcement.
  insert into public.milestone_claims (user_id, key, awarded)
  values (v_me, p_key, v_amt)
  on conflict (user_id, key) do nothing;

  if not found then
    select * into p from public.profiles where id = v_me;
    return jsonb_build_object('ok', false, 'already', true, 'earned', 0, 'key', p_key,
                              'claimed_as', p_key,
                              'discs', p.discs, 'lifetime_xp', p.lifetime_xp);
  end if;

  if v_items is not null then
    insert into public.milestone_comp_items (user_id, item_id, key)
    select v_me, unnest(v_items), p_key
    on conflict (user_id, item_id) do nothing;
  end if;

  update public.profiles set discs = coalesce(discs, 0) + v_amt
   where id = v_me returning * into p;

  return jsonb_build_object('ok', true, 'already', false, 'key', p_key,
                            'earned', v_amt, 'discs', p.discs,
                            'lifetime_xp', p.lifetime_xp);
end $function$;

revoke all on function public.wallet_claim_milestone(text) from public, anon;
grant execute on function public.wallet_claim_milestone(text) to authenticated;
