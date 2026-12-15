-- Rolled-back two-user RLS check for 20261210180000_song_notes_private.sql.
-- Runs as the API roles (authenticated + JWT sub, anon), as PostgREST does; A writes
-- through the real song_comment_add RPC. Ends in RAISE, so nothing persists.
--   supabase db query --remote --yes -f scripts/sql-checks/song-notes-private.sql
-- Pass: A_reads_own 1, note_survives_B_delete 1, every other value 0.
do $$
declare a uuid; b uuid; nid uuid; r jsonb := '{}'; n int;
begin
  select id into a from public.profiles where not coalesce(is_admin,false) order by created_at limit 1;
  select id into b from public.profiles where not coalesce(is_admin,false) and id <> a order by created_at limit 1;
  -- as A (authenticated, sub=A): write through the real RPC, read it back
  perform set_config('request.jwt.claims', json_build_object('sub',a,'role','authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  set local role authenticated;
  nid := (public.song_comment_add('vx rls test|' || md5(random()::text), 'Private note from account A')).id;
  r := r || jsonb_build_object('A_reads_own', (select count(*) from public.song_comments where id = nid));
  reset role;
  -- as B
  perform set_config('request.jwt.claims', json_build_object('sub',b,'role','authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);
  set local role authenticated;
  r := r || jsonb_build_object(
    'B_reads_A_by_id', (select count(*) from public.song_comments where id = nid),
    'B_reads_A_by_user', (select count(*) from public.song_comments where user_id = a),
    'B_reads_any_other', (select count(*) from public.song_comments where user_id <> b),
    'B_reads_others_likes', (select count(*) from public.song_comment_likes where user_id <> b));
  delete from public.song_comments where id = nid;
  get diagnostics n = row_count; r := r || jsonb_build_object('B_delete_rows', n);
  reset role;
  r := r || jsonb_build_object('note_survives_B_delete', (select count(*) from public.song_comments where id = nid));
  -- as anon
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('request.jwt.claim.sub', '', true);
  set local role anon;
  r := r || jsonb_build_object('anon_reads', (select count(*) from public.song_comments));
  reset role;
  raise exception 'RESULT %', r;   -- forces rollback: nothing persists
end $$;
