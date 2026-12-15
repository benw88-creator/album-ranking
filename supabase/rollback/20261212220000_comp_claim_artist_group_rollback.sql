-- Rollback for 20261212220000_comp_claim_artist_group.sql: wallet_claim_milestone exactly as live on Lab
-- before it (copied from ~/VINALL-db-backups/2026-12-12-lab-ach-claims/fn_wallet_claim_milestone.json),
-- then the two fold helpers dropped. No data is touched; claims made in between stay.

CREATE OR REPLACE FUNCTION public.wallet_claim_milestone(p_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_n      integer;
  v_have   integer;
  v_artist text;
  v_amt    integer := 0;
  v_items  text[];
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
    -- would otherwise both count the same unused ratings.
    perform pg_advisory_xact_lock(hashtextextended('comp_claims:' || v_me::text, 0));
    select array_agg(r.item_id) into v_items
      from public.ratings r
     where r.user_id = v_me and r.kind = 'album'
       and r.data ->> 'artistId' = v_artist
       and not exists (select 1 from public.milestone_comp_items m
                        where m.user_id = v_me and m.item_id = r.item_id);
    v_have := coalesce(array_length(v_items, 1), 0);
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
    return jsonb_build_object('ok', false, 'already', true, 'earned', 0,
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

drop function if exists public.comp_title_fold(text);
drop function if exists public.comp_artist_fold(text);
