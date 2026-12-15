-- Rolled-back check for 20261212220000_comp_claim_artist_group.sql (Completionist and
-- album milestone claims). Run on a DB that has it:
--   scripts/sb-lab.sh db query --linked -f scripts/sql-checks/comp-claims.sql
-- Everything happens inside one DO block that ENDS BY RAISING, so nothing it
-- writes can survive even if the surrounding begin/rollback were ignored: a
-- pass is the error text 'comp-claims ok'; anything else is a failure.
begin;
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid();
  c uuid := gen_random_uuid(); d uuid := gen_random_uuid();
  w jsonb; v0 bigint; v1 bigint; n int;
begin
  insert into auth.users (id, instance_id, aud, role, email)
  select u, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u || '@t.test'
    from unnest(array[a, b, c, d]) u;

  -- ---------------------------------------------------------------- folds
  -- Shared vectors with scripts/comp-fold.selfcheck.mjs (JS _artistKey side).
  if public.comp_artist_fold('The Beatles')   <> 'beatles'    then raise exception 'fold: the'; end if;
  if public.comp_artist_fold('Beyoncé')       <> 'beyonce'    then raise exception 'fold: accent'; end if;
  if public.comp_artist_fold('Sigur Rós')     <> 'sigurros'   then raise exception 'fold: accent 2'; end if;
  if public.comp_artist_fold('AC/DC')         <> 'acdc'       then raise exception 'fold: punct'; end if;
  if public.comp_artist_fold('The-Dream')     <> 'thedream'   then raise exception 'fold: the-'; end if;
  if public.comp_artist_fold('Thee Oh Sees')  <> 'theeohsees' then raise exception 'fold: thee'; end if;
  if public.comp_artist_fold('  The Weeknd')  <> 'theweeknd'  then raise exception 'fold: lead space'; end if;
  if public.comp_artist_fold('坂本龍一')       <> ''           then raise exception 'fold: cjk'; end if;
  if public.comp_artist_fold(null)            <> ''           then raise exception 'fold: null'; end if;
  if public.comp_title_fold('Lemonade [Deluxe]') <> public.comp_title_fold('Lemonade') then raise exception 'title: brackets'; end if;
  if public.comp_title_fold('Malcolm Todd (still)') <> 'malcolmtodd' then raise exception 'title: parens'; end if;
  if public.comp_title_fold('Café Bleu') <> 'cafebleu' then raise exception 'title: accent'; end if;

  -- ---------------------------------------------------------------- A: one artist, three ids
  -- Spotify-era id, a Deezer id with the name spelt without the accent, a row
  -- with no id, and the same album twice (two editions). 4 distinct albums.
  insert into public.ratings (user_id, kind, item_id, data) values
    (a, 'album', 'sA1', '{"name":"Lemonade","artist":"Beyoncé","artistId":"spBey","score":80}'),
    (a, 'album', 'sA2', '{"name":"Renaissance","artist":"Beyoncé","artistId":"spBey","score":80}'),
    (a, 'album', '901', '{"name":"Lemonade [Deluxe]","artist":"Beyonce","artistId":"111","score":80}'),
    (a, 'album', '902', '{"name":"Cowboy Carter","artist":"Beyonce","artistId":"111","score":80}'),
    (a, 'album', '903', '{"name":"4","artist":"Beyoncé","artistId":"","score":80}'),
    (a, 'album', '904', '{"name":"Blonde","artist":"Frank Ocean","artistId":"222","score":80}');

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select discs into v0 from public.profiles where id = a;
  w := public.wallet_claim_milestone('comp:111');
  if not (w ->> 'ok')::boolean or (w ->> 'earned')::int <> 4 * 800 then
    raise exception 'A: split artist should pay 4 albums once, got %', w; end if;
  select discs into v1 from public.profiles where id = a;
  if v1 - v0 <> 3200 then raise exception 'A: balance moved % not 3200', v1 - v0; end if;
  select count(*) into n from public.milestone_comp_items where user_id = a and key = 'comp:111';
  if n <> 5 then raise exception 'A: all five ratings should be spent, got %', n; end if;
  -- the other artist's rating is not spent
  if exists (select 1 from public.milestone_comp_items where user_id = a and item_id = '904') then
    raise exception 'A: another artist''s rating was spent'; end if;

  -- same key again, and the artist's other id: both "already", nothing paid
  w := public.wallet_claim_milestone('comp:111');
  if not (w ->> 'already')::boolean or (w ->> 'earned')::int <> 0 or w ->> 'claimed_as' <> 'comp:111' then
    raise exception 'A: repeat claim should be already, got %', w; end if;
  w := public.wallet_claim_milestone('comp:spBey');
  if not (w ->> 'already')::boolean or w ->> 'claimed_as' <> 'comp:111' or (w ->> 'awarded')::int <> 3200 then
    raise exception 'A: other id of a paid artist should be already (comp:111), got %', w; end if;
  select discs into v1 from public.profiles where id = a;
  if v1 - v0 <> 3200 then raise exception 'A: balance moved on an already claim'; end if;
  select count(*) into n from public.milestone_claims where user_id = a and key like 'comp:%';
  if n <> 1 then raise exception 'A: % comp claims, expected 1', n; end if;

  -- album milestone: pays once, then already (not "not there yet")
  w := public.wallet_claim_milestone('albums:5');
  if not (w ->> 'ok')::boolean or (w ->> 'earned')::int <> 1000 then raise exception 'A: albums:5 got %', w; end if;
  w := public.wallet_claim_milestone('albums:5');
  if not (w ->> 'already')::boolean or (w ->> 'earned')::int <> 0 then raise exception 'A: albums:5 twice got %', w; end if;
  begin w := public.wallet_claim_milestone('albums:10'); raise exception 'A: albums:10 paid with 6 ratings';
  exception when others then if sqlerrm not like 'Not there yet%' then raise; end if; end;
  begin w := public.wallet_claim_milestone('albums:7'); raise exception 'A: unknown milestone paid';
  exception when others then if sqlerrm not like 'Unknown milestone%' then raise; end if; end;
  begin w := public.wallet_claim_milestone('comp:bad-id!'); raise exception 'A: malformed key paid';
  exception when others then if sqlerrm not like 'Unknown milestone%' then raise; end if; end;

  -- ---------------------------------------------------------------- B: the Malcolm Todd shape
  -- Paid under the Spotify id, then rated again under the Deezer id: the page
  -- offers comp:<deezer>; it must answer already (paid as the Spotify key).
  insert into public.ratings (user_id, kind, item_id, data) values
    (b, 'album', 'm1', '{"name":"Malcolm Todd","artist":"Malcolm Todd","artistId":"spMT","score":87}'),
    (b, 'album', 'm2', '{"name":"Malcolm Todd (still)","artist":"Malcolm Todd","artistId":"spMT","score":83}'),
    (b, 'album', 'm3', '{"name":"Sweet Boy","artist":"Malcolm Todd","artistId":"spMT","score":89}'),
    (b, 'album', 'm4', '{"name":"Do That Again","artist":"Malcolm Todd","artistId":"spMT","score":60}'),
    (b, 'album', 'm5', '{"name":"Shower Shoes","artist":"Malcolm Todd","artistId":"spMT","score":97}');
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  w := public.wallet_claim_milestone('comp:spMT');
  if (w ->> 'earned')::int <> 4 * 800 then raise exception 'B: first claim got %', w; end if;
  insert into public.ratings (user_id, kind, item_id, data) values
    (b, 'album', '479290625', '{"name":"Demos Before Prom","artist":"Malcolm Todd","artistId":"193142737","score":97}'),
    (b, 'album', '567736181', '{"name":"Sweet Boy","artist":"Malcolm Todd","artistId":"","score":91}');
  select discs into v0 from public.profiles where id = b;
  w := public.wallet_claim_milestone('comp:193142737');
  if not (w ->> 'already')::boolean or w ->> 'claimed_as' <> 'comp:spMT' then
    raise exception 'B: Deezer key for a paid artist should be already (comp:spMT), got %', w; end if;
  select discs into v1 from public.profiles where id = b;
  if v1 <> v0 then raise exception 'B: balance moved'; end if;

  -- ---------------------------------------------------------------- C: two a day
  insert into public.ratings (user_id, kind, item_id, data)
  select c, 'album', 'c' || g || '_' || i,
         jsonb_build_object('name', 'Album ' || i, 'artist', 'Artist ' || g, 'artistId', 'art' || g, 'score', 70)
    from generate_series(1, 3) g, generate_series(1, 2) i;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  w := public.wallet_claim_milestone('comp:art1');
  if (w ->> 'earned')::int <> 1600 then raise exception 'C: claim 1 got %', w; end if;
  w := public.wallet_claim_milestone('comp:art2');
  if (w ->> 'earned')::int <> 1600 then raise exception 'C: claim 2 got %', w; end if;
  begin w := public.wallet_claim_milestone('comp:art3'); raise exception 'C: third discography in a day paid';
  exception when others then if sqlerrm not like 'Two discography rewards a day%' then raise; end if; end;
  -- a repeat of a key already claimed today is "already", not the cap
  w := public.wallet_claim_milestone('comp:art1');
  if not (w ->> 'already')::boolean then raise exception 'C: repeat under the cap got %', w; end if;

  -- ---------------------------------------------------------------- D: too few / nobody
  insert into public.ratings (user_id, kind, item_id, data) values
    (d, 'album', 'd1', '{"name":"Solo","artist":"One Album Act","artistId":"333","score":50}'),
    (d, 'album', 'd2', '{"name":"Solo (Deluxe)","artist":"One Album Act","artistId":"333","score":50}');
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  -- two ratings of ONE album (two editions) are one album: not enough
  begin w := public.wallet_claim_milestone('comp:333'); raise exception 'D: two editions of one album paid';
  exception when others then if sqlerrm not like 'Rate at least two%' then raise; end if; end;
  begin w := public.wallet_claim_milestone('comp:nobody'); raise exception 'D: unknown artist paid';
  exception when others then if sqlerrm not like 'Rate at least two%' then raise; end if; end;
  select count(*) into n from public.milestone_claims where user_id = d;
  if n <> 0 then raise exception 'D: a refused claim left a row'; end if;

  perform set_config('request.jwt.claims', '', true);
  begin w := public.wallet_claim_milestone('albums:1'); raise exception 'signed-out claim paid';
  exception when others then if sqlerrm not like 'Not signed in%' then raise; end if; end;

  -- ---------------------------------------------------------------- U: unreleased albums never count
  -- A user-made 'ua-' album rated under a real artist adds nothing, and cannot
  -- by itself make the two-album floor.
  insert into public.ratings (user_id, kind, item_id, data) values
    (d, 'album', 'u1', '{"name":"Real One","artist":"Some Band","artistId":"444","score":70}'),
    (d, 'album', 'ua-x1', '{"name":"Fake Two","artist":"Some Band","artistId":"444","score":70}'),
    (d, 'album', 'ua-x2', '{"name":"Fake Three","artist":"Some Band","artistId":"","score":70}');
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  begin w := public.wallet_claim_milestone('comp:444'); raise exception 'U: unreleased albums made the floor';
  exception when others then if sqlerrm not like 'Rate at least two%' then raise; end if; end;
  insert into public.ratings (user_id, kind, item_id, data) values
    (d, 'album', 'u2', '{"name":"Real Two","artist":"Some Band","artistId":"444","score":70}');
  w := public.wallet_claim_milestone('comp:444');
  if (w ->> 'earned')::int <> 2 * 800 then raise exception 'U: ua- rows were paid, got %', w; end if;
  if exists (select 1 from public.milestone_comp_items where user_id = d and item_id like 'ua-%') then
    raise exception 'U: a ua- rating was spent'; end if;

  raise exception 'comp-claims ok';
end $$;
rollback;
