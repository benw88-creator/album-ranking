-- Rollback for 20261212250000_unreleased_singles (Lab). Restores admin_resolve,
-- delete_my_data and the reports kinds as they were before (saved live in
-- ~/VINALL-db-backups/2026-12-12-lab-pre-unreleased-songs/), then drops the
-- song catalogue. Ratings of us- ids stay in ratings.
begin;
delete from public.reports where target_kind = 'unreleased_single';
CREATE OR REPLACE FUNCTION public.delete_my_data()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_me uuid := auth.uid();
  t    text;
  c    text;
  pairs text[][] := array[
    ['lore_answers','user_id'], ['ratings','user_id'], ['crate_feed','user_id'],
    ['feed_likes','user_id'], ['feed_comments','user_id'], ['follows','follower_id'],
    ['follows','following_id'], ['groove_members','user_id'], ['grooves','owner_id'],
    ['lists','user_id'], ['leaderboard_times','user_id'], ['analytics_events','user_id'],
    ['reports','reporter_id'], ['blocks','blocker_id'], ['blocks','blocked_id'],
    ['notifications','user_id'], ['notifications','actor_id'],
    ['app_state','user_id'], ['listening_plays','user_id'], ['collection','user_id'],
    ['milestone_claims','user_id'], ['recall_results','user_id'],
    ['suggestions','user_id'], ['liked_songs','user_id'], ['streak_goals','user_id'],
    ['fy_events','user_id'], ['mm_days','user_id'],
    ['social_asks','sender_id'], ['social_asks','recipient_id'],
    ['referral_codes','user_id'], ['referral_misses','user_id'],
    ['referral_redemptions','redeemer_id'],
    ['push_subscriptions','user_id'], ['push_devices','user_id'], ['notify_prefs','user_id']
  ];
  i int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  update public.referral_redemptions set owner_id = null where owner_id = v_me;
  update public.unreleased_albums set created_by = null where created_by = v_me;
  update public.unreleased_album_tracks set created_by = null where created_by = v_me;

  for i in 1 .. array_length(pairs, 1) loop
    t := pairs[i][1];
    c := pairs[i][2];
    if to_regclass('public.' || t) is not null
       and exists (select 1 from information_schema.columns
                   where table_schema = 'public' and table_name = t and column_name = c) then
      execute format('delete from public.%I where %I = $1', t, c) using v_me;
    end if;
  end loop;

  delete from public.profiles where id = v_me;
end;
$function$
;

CREATE OR REPLACE FUNCTION public.admin_resolve(p_kind text, p_target text, p_action text, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_author uuid;
  v_removed int := 0;
  v_status text := case when p_action = 'dismiss' then 'dismissed' else 'actioned' end;
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  if p_action not in ('dismiss', 'remove', 'suspend', 'remove_suspend') then raise exception 'bad_action'; end if;
  select target_user_id into v_author from public.reports
   where target_kind = p_kind and target_id = p_target and target_user_id is not null limit 1;
  if p_kind = 'user' then v_author := coalesce(v_author, p_target::uuid); end if;
  if p_kind = 'unreleased_album' then
    v_author := coalesce(v_author, (select created_by from public.unreleased_albums where id = p_target));
  end if;

  if p_action in ('remove', 'remove_suspend') then
    if p_kind = 'feed' then delete from public.crate_feed where id::text = p_target;
    elsif p_kind = 'comment' and p_target like 'sc:%' then delete from public.song_comments where 'sc:' || id::text = p_target;
    elsif p_kind = 'comment' and p_target like 'fc:%' then delete from public.feed_comments where 'fc:' || id::text = p_target;
    elsif p_kind = 'moment' then delete from public.moments where id::text = p_target;
    elsif p_kind = 'list' then delete from public.lists where id::text = p_target;
    elsif p_kind = 'groove' then delete from public.grooves where id::text = p_target;
    elsif p_kind = 'lore' then update public.lore_answers set note = null where id::text = p_target;
    elsif p_kind = 'unreleased_song' then update public.unreleased_songs set removed_at = now() where id = p_target and removed_at is null;
    elsif p_kind = 'unreleased_album' then update public.unreleased_albums set removed_at = now() where id = p_target and removed_at is null;
    elsif p_kind = 'user' then
      -- A profile is not deleted by a moderator; what people can see of it is.
      update public.profiles set bio = '', avatar_url = '' where id = v_author;
    end if;
    get diagnostics v_removed = row_count;
  end if;

  if p_action in ('suspend', 'remove_suspend') and v_author is not null then
    if v_author = auth.uid() then raise exception 'cannot_suspend_self'; end if;
    update auth.users set banned_until = now() + interval '100 years' where id = v_author;
    delete from auth.sessions where user_id = v_author;
  end if;

  update public.reports set status = v_status, resolved_at = now(), resolved_by = auth.uid(), resolution = p_note
   where target_kind = p_kind and target_id = p_target and status = 'open';

  insert into public.notifications (user_id, actor_id, type, data)
  select distinct reporter_id, auth.uid(), 'report_update', jsonb_build_object('outcome', v_status, 'kind', p_kind)
    from public.reports where target_kind = p_kind and target_id = p_target and reporter_id <> auth.uid();
  if p_action in ('remove', 'remove_suspend') and v_author is not null and v_removed > 0 then
    insert into public.notifications (user_id, actor_id, type, data)
    values (v_author, auth.uid(), 'content_removed', jsonb_build_object('kind', p_kind, 'note', p_note));
  end if;
  return jsonb_build_object('ok', true, 'status', v_status, 'removed', v_removed);
end $function$
;

alter table public.reports drop constraint if exists reports_target_kind_check;
alter table public.reports add constraint reports_target_kind_check CHECK ((target_kind = ANY (ARRAY['user'::text, 'lore'::text, 'list'::text, 'comment'::text, 'groove'::text, 'feed'::text, 'moment'::text, 'unreleased_song'::text, 'unreleased_album'::text])));

drop function if exists public.unreleased_song_create(text, text, text);
drop function if exists public.unreleased_song_search(text);
drop table if exists public.unreleased_singles;
commit;
