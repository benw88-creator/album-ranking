-- Rollback of 20261210180000_song_notes_private: song comments public again
-- (the 20261014140000 policies, verbatim).
drop policy if exists "song comments readable" on public.song_comments;
create policy "song comments readable" on public.song_comments
  for select using (
    not hidden
    or user_id = auth.uid()
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin)
  );

drop policy if exists "song comment likes readable" on public.song_comment_likes;
create policy "song comment likes readable" on public.song_comment_likes for select using (true);
