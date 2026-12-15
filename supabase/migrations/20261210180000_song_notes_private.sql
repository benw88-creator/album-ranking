-- VINALL 1.0.2 (Lab): song comments become private notes.
--
-- A song comment is now read by its author only. Admins keep read access for
-- moderation (reports already reach them through security-definer functions;
-- this keeps the ModQueue's direct reads working). No rows are changed,
-- deleted or re-owned. Likes on comments become readable only by the person
-- who gave them (the client only ever read its own).
--
-- Idempotent. Rollback: supabase/rollback/20261210180000_song_notes_private.sql

drop policy if exists "song comments readable" on public.song_comments;
create policy "song comments readable" on public.song_comments
  for select using (
    user_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)
  );

drop policy if exists "song comment likes readable" on public.song_comment_likes;
create policy "song comment likes readable" on public.song_comment_likes
  for select using (user_id = auth.uid());

-- Guard kept from 20261014140000: writes stay RPC-only.
do $$ begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'song_comments'
             and cmd in ('INSERT', 'UPDATE', 'ALL')) then
    raise exception 'song_comments must have no insert/update policy';
  end if;
end $$;
