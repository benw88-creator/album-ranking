-- Follow-up to 20261215120000_security_audit (2026-12-15): its notification guard kept
-- suggestion kind 'album'|'song' only, but the client also recommends lists
-- (kind 'list'): those were relabelled 'album' and opened an album page with a list
-- id. Same function, 'list' allowed. Idempotent (create or replace).
begin;
create or replace function public.guard_client_notification()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  f jsonb;
  d jsonb := coalesce(new.data, '{}'::jsonb);
  v_item jsonb;
  v_art text;
  v_out jsonb;
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.type not in ('follow', 'suggestion', 'groove_invite', 'review_like', 'rated_too') then
    raise exception 'notification type not allowed';
  end if;
  if not public.can_message(new.user_id) then return null; end if;   -- self or blocked: dropped silently
  f := coalesce(public.notification_guard_facts(new.actor_id, d ->> 'groove_id'), '{}'::jsonb);
  if (f ->> 'sent_last_hour')::int >= 60 then raise exception 'too many notifications'; end if;

  if jsonb_typeof(d -> 'item') = 'object' then
    v_art := coalesce(d #>> '{item,art}', '');
    if v_art !~ '^https://(cdn-images\.dzcdn\.net|e-cdns-images\.dzcdn\.net|i\.scdn\.co|is[0-9]+-ssl\.mzstatic\.com)/[^\s''"()\\<>]*$' then
      v_art := '';
    end if;
    v_item := jsonb_strip_nulls(jsonb_build_object(
      'id', left(d #>> '{item,id}', 64),
      'name', left(coalesce(d #>> '{item,name}', ''), 120),
      'artist', left(coalesce(d #>> '{item,artist}', ''), 120),
      'album', left(d #>> '{item,album}', 120),
      'album_id', left(d #>> '{item,album_id}', 64),
      'art', v_art));
    if public.is_abusive_text(v_item ->> 'name') or public.is_abusive_text(v_item ->> 'artist')
       or public.is_abusive_text(v_item ->> 'album') then
      raise exception 'abusive text';
    end if;
  end if;

  -- Only what each type renders; anything else a client sent is dropped.
  v_out := jsonb_build_object('username', coalesce(f ->> 'username', 'someone'),
                              'avatar_url', coalesce(f ->> 'avatar_url', ''));
  if new.type = 'suggestion' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'kind', case when d ->> 'kind' in ('album', 'song', 'list') then d ->> 'kind' else 'album' end,
      'item', v_item,
      'note', case when d ->> 'note' in ('love', 'you', 'loud', 'trust', 'night', 'verdict') then d ->> 'note' end));
  elsif new.type = 'groove_invite' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'groove_id', case when d ->> 'groove_id' ~ '^[0-9a-f-]{36}$' then d ->> 'groove_id' end,
      'groove_name', coalesce(f ->> 'groove_name', '')));
  elsif new.type = 'review_like' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object('item', v_item));
  elsif new.type = 'rated_too' then
    v_out := v_out || jsonb_strip_nulls(jsonb_build_object(
      'item', v_item,
      'score', case when d ->> 'score' ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then (d ->> 'score')::numeric end,
      'yours', case when d ->> 'yours' ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' then (d ->> 'yours')::numeric end));
  end if;
  new.data := v_out;
  return new;
end
$function$;
commit;
