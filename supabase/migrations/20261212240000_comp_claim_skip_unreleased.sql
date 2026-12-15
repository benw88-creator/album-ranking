-- ============================================================================
-- Completionist ignores unreleased albums (1.0.2, 2026-12-12).
--
-- Unreleased albums (item_id 'ua-…', migration 20261212230000) are created by
-- users (5 a day), carry any artist name the creator types, and are rated like
-- any album. 20261212220000 counts a discography by folded artist name, so each
-- one rated under a real artist added +800 to that artist's Completionist (cap
-- 15 albums), through the normal UI. A Completionist is "every studio album",
-- which an unreleased album is not, so 'ua-%' rows are left out of all three
-- reads: the artist's names, the artist's ids, and the count. Nothing else in
-- the function changes (copied from 20261212220000 with only that condition).
-- The client's compArtistGroups() skips 'ua-' crate keys the same way.
-- Album milestones (albums:N) still count every rated album, unreleased ones
-- included, on both sides, as before.
--
-- Lab-only. Idempotent. Rollback: re-run 20261212220000 (its function body).
-- Check: scripts/sql-checks/comp-claims.sql (case U).
-- ============================================================================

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
             where r.user_id = v_me and r.kind = 'album' and r.item_id not like 'ua-%'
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
                   where r.user_id = v_me and r.kind = 'album' and r.item_id not like 'ua-%'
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
     where r.user_id = v_me and r.kind = 'album' and r.item_id not like 'ua-%'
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
