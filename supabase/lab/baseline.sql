-- VINALL Lab baseline: production STRUCTURE only (no rows), taken 2026-11-03.
-- Only change from production: push trigger posts to the lab site.

SET default_transaction_read_only = off;

SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;

ALTER ROLE "anon" SET "statement_timeout" TO '3s';

ALTER ROLE "authenticated" SET "statement_timeout" TO '8s';

ALTER ROLE "authenticator" SET "statement_timeout" TO '8s';


RESET ALL;



SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;


CREATE EXTENSION IF NOT EXISTS "pg_cron" WITH SCHEMA "pg_catalog";






CREATE EXTENSION IF NOT EXISTS "pg_net" WITH SCHEMA "extensions";






COMMENT ON SCHEMA "public" IS 'standard public schema';



CREATE EXTENSION IF NOT EXISTS "pg_stat_statements" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "pgcrypto" WITH SCHEMA "extensions";






CREATE EXTENSION IF NOT EXISTS "supabase_vault" WITH SCHEMA "vault";






CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA "extensions";





SET default_tablespace = '';

SET default_table_access_method = "heap";


CREATE TABLE IF NOT EXISTS "public"."game_runs" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "game" "text" NOT NULL,
    "mode" "text" NOT NULL,
    "artist_key" "text",
    "artist_label" "text",
    "day" integer,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "finished_at" timestamp with time zone,
    "elapsed_ms" integer,
    "score" integer,
    "detail" "jsonb",
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    CONSTRAINT "game_runs_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'done'::"text", 'void'::"text"])))
);


ALTER TABLE "public"."game_runs" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_game_keep_best"("p_run" "public"."game_runs", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer) RETURNS "void"
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  insert into public.game_bests (game, mode, artist_key, day, user_id, artist_label, score, elapsed_ms, run_id, achieved_at)
  values (p_run.game, p_run.mode, p_artist, p_day, p_run.user_id, p_run.artist_label, p_score, p_ms, p_run.id, now())
  on conflict (game, mode, artist_key, day, user_id) do update
    set artist_label = excluded.artist_label, score = excluded.score, elapsed_ms = excluded.elapsed_ms,
        run_id = excluded.run_id, achieved_at = excluded.achieved_at
    where excluded.score > public.game_bests.score
       or (excluded.score = public.game_bests.score and excluded.elapsed_ms < public.game_bests.elapsed_ms)
$$;


ALTER FUNCTION "public"."_game_keep_best"("p_run" "public"."game_runs", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_game_rank"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer, "p_me" "uuid", "p_friends" boolean) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'rank', 1 + count(*) filter (where b.score > p_score or (b.score = p_score and b.elapsed_ms < p_ms)),
    'total', count(*))
  from public.game_bests b
  where b.game = p_game and b.mode = p_mode and b.artist_key = p_artist and b.day = p_day
    and (not p_friends or b.user_id = p_me
         or b.user_id in (select f.following_id from public.follows f where f.follower_id = p_me))
$$;


ALTER FUNCTION "public"."_game_rank"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer, "p_me" "uuid", "p_friends" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."_recall_tutorial_rank"("p_score" integer, "p_ms" integer, "p_at" timestamp with time zone) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'rank', 1 + count(*) filter (where t.score > p_score
                                    or (t.score = p_score and t.elapsed_ms < p_ms)
                                    or (t.score = p_score and t.elapsed_ms = p_ms and t.created_at < p_at)),
    'total', count(*))
  from public.recall_tutorial t
$$;


ALTER FUNCTION "public"."_recall_tutorial_rank"("p_score" integer, "p_ms" integer, "p_at" timestamp with time zone) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_reports"("p_status" "text" DEFAULT 'open'::"text", "p_limit" integer DEFAULT 100) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  return coalesce((
    select jsonb_agg(x order by x.first_at) from (
      select r.target_kind kind, r.target_id target, max(r.target_user_id::text) target_user,
             (select username from public.profiles where id = max(r.target_user_id::text)::uuid) target_username,
             (select coalesce(banned_until > now(), false) from auth.users where id = max(r.target_user_id::text)::uuid) suspended,
             count(*) reports, min(r.created_at) first_at,
             jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'note', r.note, 'at', r.created_at,
               'reporter', (select username from public.profiles where id = r.reporter_id)) order by r.created_at) items,
             case r.target_kind
               when 'feed' then (select coalesce(note, '') || ' [' || album_name || ', ' || score || ']' from public.crate_feed where id::text = r.target_id)
               when 'comment' then coalesce(
                 (select body from public.song_comments where 'sc:' || id::text = r.target_id),
                 (select body from public.feed_comments where 'fc:' || id::text = r.target_id))
               when 'moment' then (select coalesce(track_name, '') || ' — ' || coalesce(featuring, '') from public.moments where id::text = r.target_id)
               when 'list' then (select title from public.lists where id::text = r.target_id)
               when 'groove' then (select name from public.grooves where id::text = r.target_id)
               when 'lore' then (select note from public.lore_answers where id::text = r.target_id)
               when 'user' then (select username || ' — ' || coalesce(bio, '') from public.profiles where id::text = r.target_id)
             end content
        from public.reports r
       where r.status = coalesce(p_status, 'open')
       group by r.target_kind, r.target_id
       limit greatest(1, least(p_limit, 500))
    ) x), '[]'::jsonb);
end $$;


ALTER FUNCTION "public"."admin_reports"("p_status" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_resolve"("p_kind" "text", "p_target" "text", "p_action" "text", "p_note" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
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

  if p_action in ('remove', 'remove_suspend') then
    if p_kind = 'feed' then delete from public.crate_feed where id::text = p_target;
    elsif p_kind = 'comment' and p_target like 'sc:%' then delete from public.song_comments where 'sc:' || id::text = p_target;
    elsif p_kind = 'comment' and p_target like 'fc:%' then delete from public.feed_comments where 'fc:' || id::text = p_target;
    elsif p_kind = 'moment' then delete from public.moments where id::text = p_target;
    elsif p_kind = 'list' then delete from public.lists where id::text = p_target;
    elsif p_kind = 'groove' then delete from public.grooves where id::text = p_target;
    elsif p_kind = 'lore' then update public.lore_answers set note = null where id::text = p_target;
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
end $$;


ALTER FUNCTION "public"."admin_resolve"("p_kind" "text", "p_target" "text", "p_action" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."admin_unsuspend"("p_user" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if not public.is_admin() then raise exception 'not_admin'; end if;
  update auth.users set banned_until = null where id = p_user;
end $$;


ALTER FUNCTION "public"."admin_unsuspend"("p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."album_match_key"("p_name" "text", "p_artist" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select case when n = '' then '' else n || '|' || a end
  from (
    select
      regexp_replace(translate(lower(regexp_replace(coalesce(p_name, ''),   '\([^)]*\)|\[[^\]]*\]', '', 'g')), 'áàâäãåÁÀÂÄÃÅéèêëÉÈÊËíìîïÍÌÎÏóòôöõÓÒÔÖÕúùûüÚÙÛÜñÑçÇýÿŷ', 'aaaaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuunnccyyy'), '[^a-z0-9]', '', 'g') as n,
      regexp_replace(translate(lower(regexp_replace(coalesce(p_artist, ''), '\([^)]*\)|\[[^\]]*\]', '', 'g')), 'áàâäãåÁÀÂÄÃÅéèêëÉÈÊËíìîïÍÌÎÏóòôöõÓÒÔÖÕúùûüÚÙÛÜñÑçÇýÿŷ', 'aaaaaaaaaaaaeeeeeeeeiiiiiiiioooooooooouuuuuuuunnccyyy'), '[^a-z0-9]', '', 'g') as a
  ) t;
$$;


ALTER FUNCTION "public"."album_match_key"("p_name" "text", "p_artist" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."analytics_questions"("p_days" integer DEFAULT 30) RETURNS TABLE("question_id" "text", "shown" bigint, "answered" bigint, "skipped" bigint, "other_used" bigint)
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_since timestamptz := now() - make_interval(days => greatest(p_days, 1));
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'Admins only';
  end if;
  return query
  select (e.props->>'q')::text as question_id,
         count(*) filter (where e.name = 'question_shown')    as shown,
         count(*) filter (where e.name = 'question_answered') as answered,
         count(*) filter (where e.name = 'question_skipped')  as skipped,
         count(*) filter (where e.name = 'question_other')    as other_used
  from public.analytics_events e
  where e.created_at > v_since
    and e.name in ('question_shown','question_answered','question_skipped','question_other')
    and e.props ? 'q'
  group by 1
  order by shown desc nulls last;
end;
$$;


ALTER FUNCTION "public"."analytics_questions"("p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."analytics_summary"("p_days" integer DEFAULT 14) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_since timestamptz := now() - make_interval(days => greatest(p_days, 1));
  v_out   jsonb;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'Admins only';
  end if;

  select jsonb_build_object(
    'days', p_days,
    'active_users',      (select count(distinct user_id) from public.analytics_events where created_at > v_since),
    'questions_shown',   (select count(*) from public.analytics_events where name = 'question_shown'    and created_at > v_since),
    'questions_answered',(select count(*) from public.analytics_events where name = 'question_answered' and created_at > v_since),
    'questions_skipped', (select count(*) from public.analytics_events where name = 'question_skipped'  and created_at > v_since),
    'other_used',        (select count(*) from public.analytics_events where name = 'question_other'    and created_at > v_since),
    'notes_added',       (select count(*) from public.analytics_events where name = 'note_added'        and created_at > v_since),
    'today_opened',      (select count(*) from public.analytics_events where name = 'today_opened'      and created_at > v_since),
    -- the retention number that actually matters
    'answered_2_plus',   (select count(*) from (
                            select user_id from public.analytics_events
                            where name = 'question_answered' and created_at > v_since
                            group by user_id having count(*) >= 2) t),
    'answerers',         (select count(distinct user_id) from public.analytics_events
                            where name = 'question_answered' and created_at > v_since),
    'total_lore',        (select count(*) from public.lore_answers where not skipped and choice is not null)
  ) into v_out;
  return v_out;
end;
$$;


ALTER FUNCTION "public"."analytics_summary"("p_days" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."app_state_key_cap"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if exists (select 1 from public.app_state where user_id = new.user_id and key = new.key) then return new; end if;
  if (select count(*) from public.app_state where user_id = new.user_id) >= 100 then
    raise exception 'Too many saved keys' using errcode = 'P0429';
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."app_state_key_cap"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."award_lore_disc"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_today date := (now() at time zone 'utc')::date;
begin
  if new.skipped or new.choice is null then return new; end if;
  update public.profiles set
    discs = coalesce(discs, 0) + 250,
    lore_awards_count = case when lore_awards_date is distinct from v_today then 1
                             else coalesce(lore_awards_count, 0) + 1 end,
    lore_awards_date = v_today
  where id = new.user_id
    and (lore_awards_date is distinct from v_today or coalesce(lore_awards_count, 0) < 20);
  return new;
end $$;


ALTER FUNCTION "public"."award_lore_disc"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bid_wars" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "initiator_id" "uuid" NOT NULL,
    "opponent_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "chips" integer DEFAULT 100 NOT NULL,
    "records" "jsonb" NOT NULL,
    "winner_id" "uuid",
    "initiator_total" bigint,
    "opponent_total" bigint,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_at" timestamp with time zone,
    "mode" "text" DEFAULT 'streams'::"text" NOT NULL,
    "initiator_award" integer,
    "opponent_award" integer,
    CONSTRAINT "bid_wars_mode_check" CHECK (("mode" = ANY (ARRAY['streams'::"text", 'market'::"text"]))),
    CONSTRAINT "bid_wars_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'resolved'::"text", 'declined'::"text"]))),
    CONSTRAINT "no_self_war" CHECK (("initiator_id" <> "opponent_id"))
);


ALTER TABLE "public"."bid_wars" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bid_war_create_from"("p_initiator" "uuid", "p_opponent" "uuid", "p_records" "jsonb", "p_mode" "text" DEFAULT 'streams'::"text") RETURNS "public"."bid_wars"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_war public.bid_wars;
begin
  if p_initiator is null or p_opponent is null then raise exception 'Missing player'; end if;
  if p_initiator = p_opponent then raise exception 'You cannot challenge yourself'; end if;
  if p_mode not in ('streams', 'market') then raise exception 'Unknown mode: %', p_mode; end if;
  if not exists (select 1 from public.profiles where id = p_opponent) then
    raise exception 'That player does not exist';
  end if;
  if jsonb_array_length(p_records) <> 5 then raise exception 'A war needs five records'; end if;

  if exists (
    select 1 from public.bid_wars
    where status = 'pending'
      and ((initiator_id = p_initiator and opponent_id = p_opponent)
        or (initiator_id = p_opponent and opponent_id = p_initiator))
  ) then
    raise exception 'You already have a war running with them';
  end if;

  insert into public.bid_wars (initiator_id, opponent_id, records, mode)
  values (p_initiator, p_opponent,
          (select jsonb_agg(r - 'value') from jsonb_array_elements(p_records) r),
          p_mode)
  returning * into v_war;

  insert into public.bid_war_values (war_id, album_id, value)
  select v_war.id, r->>'album_id', (r->>'value')::bigint
  from jsonb_array_elements(p_records) r;

  insert into public.notifications (user_id, actor_id, type, data)
  select p_opponent, p_initiator, 'bid_war_challenge',
         jsonb_build_object('username', coalesce(p.username, 'someone'),
                            'avatar_url', coalesce(p.avatar_url, ''),
                            'war_id', v_war.id,
                            'mode', p_mode)
  from public.profiles p where p.id = p_initiator;

  return v_war;
end;
$$;


ALTER FUNCTION "public"."bid_war_create_from"("p_initiator" "uuid", "p_opponent" "uuid", "p_records" "jsonb", "p_mode" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bid_war_decline"("p_war" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  update public.bid_wars set status = 'declined'
    where id = p_war and status = 'pending'
      and (opponent_id = v_me or initiator_id = v_me);
  if not found then raise exception 'Nothing to decline'; end if;
end;
$$;


ALTER FUNCTION "public"."bid_war_decline"("p_war" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bid_war_pool"("p_limit" integer DEFAULT 24) RETURNS TABLE("album_id" "text", "name" "text", "artist" "text", "art" "text")
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select album_id, name, artist, art
  from (
    select album_id,
           max(album_name)   as name,
           max(album_artist) as artist,
           max(album_art)    as art
    from public.crate_feed
    where album_id is not null and album_name is not null
    group by album_id
    order by count(*) desc, album_id
    limit 40
  ) pool
  order by random()
  limit p_limit;
$$;


ALTER FUNCTION "public"."bid_war_pool"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."bid_war_submit"("p_war" "uuid", "p_bids" "jsonb") RETURNS "public"."bid_wars"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare
  v_me      uuid := auth.uid();
  v_war     public.bid_wars;
  v_other   uuid;
  v_sum     numeric;
  v_a       jsonb;
  v_b       jsonb;
  v_ta      numeric := 0;
  v_tb      numeric := 0;
  v_records jsonb := '[]'::jsonb;
  v_winner  uuid;
  v_val     numeric;
  v_bid_a   numeric;
  v_bid_b   numeric;
  v_key     text;
  r         jsonb;
  v_pay_a   integer;
  v_pay_b   integer;
  v_paid_a  integer;
  v_paid_b  integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into v_war from public.bid_wars where id = p_war for update;
  if v_war.id is null then raise exception 'War not found'; end if;
  if v_me <> v_war.initiator_id and v_me <> v_war.opponent_id then
    raise exception 'Not your war';
  end if;
  if v_war.status <> 'pending' then raise exception 'This war is already settled'; end if;
  if exists (select 1 from public.bid_war_bids where war_id = p_war and user_id = v_me) then
    raise exception 'You have already bid on this war';
  end if;

  -- Validate against the board, not against anything the client claims.
  if jsonb_typeof(p_bids) <> 'object' then raise exception 'Malformed bids'; end if;

  if exists (
    select 1 from jsonb_each_text(p_bids) b
    where b.key not in (select x->>'album_id' from jsonb_array_elements(v_war.records) x)
  ) then raise exception 'Bid placed on a record that is not in this war'; end if;

  if exists (select 1 from jsonb_each_text(p_bids) b where b.value !~ '^[0-9]+$') then
    raise exception 'Bids must be whole, non-negative numbers';
  end if;

  select coalesce(sum(b.value::numeric), 0) into v_sum from jsonb_each_text(p_bids) b;
  if v_sum > v_war.chips then
    raise exception 'That spends % chips but you only have %', v_sum, v_war.chips;
  end if;

  insert into public.bid_war_bids (war_id, user_id, bids) values (p_war, v_me, p_bids);

  v_other := case when v_me = v_war.initiator_id
                  then v_war.opponent_id else v_war.initiator_id end;

  -- Other player hasn't bid yet: nudge them and stop here.
  if not exists (select 1 from public.bid_war_bids where war_id = p_war and user_id = v_other) then
    insert into public.notifications (user_id, actor_id, type, data)
    select v_other, v_me, 'bid_war_turn',
           jsonb_build_object('username', coalesce(p.username, 'someone'),
                              'avatar_url', coalesce(p.avatar_url, ''),
                              'war_id', p_war)
    from public.profiles p where p.id = v_me;
    return v_war;
  end if;

  -- Both bids are in. Settle it.
  select bids into v_a from public.bid_war_bids
    where war_id = p_war and user_id = v_war.initiator_id;
  select bids into v_b from public.bid_war_bids
    where war_id = p_war and user_id = v_war.opponent_id;

  for r in select value from jsonb_array_elements(v_war.records) loop
    v_key := r->>'album_id';
    select value into v_val from public.bid_war_values
      where war_id = p_war and album_id = v_key;
    v_val   := coalesce(v_val, 0);
    v_bid_a := coalesce((v_a->>v_key)::numeric, 0);
    v_bid_b := coalesce((v_b->>v_key)::numeric, 0);

    -- Equal bids: the record goes to nobody. Cleaner than a coin flip, and
    -- it means a tie is a decision both players can reason about up front.
    if    v_bid_a > v_bid_b then v_ta := v_ta + v_val;
    elsif v_bid_b > v_bid_a then v_tb := v_tb + v_val;
    end if;

    v_records := v_records || jsonb_build_array(
      r || jsonb_build_object(
        'value',         v_val,
        'bid_initiator', v_bid_a,
        'bid_opponent',  v_bid_b,
        'won_by', case when v_bid_a > v_bid_b then v_war.initiator_id
                       when v_bid_b > v_bid_a then v_war.opponent_id
                       else null end)
    );
  end loop;

  v_winner := case when v_ta > v_tb then v_war.initiator_id
                   when v_tb > v_ta then v_war.opponent_id
                   else null end;

  update public.bid_wars set
    status          = 'resolved',
    records         = v_records,
    initiator_total = v_ta,
    opponent_total  = v_tb,
    winner_id       = v_winner,
    resolved_at     = now()
  where id = p_war
  returning * into v_war;

  -- Discs are awarded here rather than in the browser, so a Bid War payout
  -- is the one part of the economy a client cannot invent. A loss still pays
  -- something: turning up should never be worth nothing.
  --
  -- Through war_award(), which applies the daily cap. A war cannot be forged
  -- but it CAN be manufactured, and at these amounts that is the whole risk —
  -- see the header. The awards are applied in uuid order so two wars between
  -- the same pair settling at once cannot deadlock on each other's profiles.
  if v_winner is null then
    v_pay_a := 1500; v_pay_b := 1500;
  elsif v_winner = v_war.initiator_id then
    v_pay_a := 3000; v_pay_b := 800;
  else
    v_pay_a := 800;  v_pay_b := 3000;
  end if;

  if v_war.initiator_id < v_war.opponent_id then
    v_paid_a := public.war_award(v_war.initiator_id, v_pay_a);
    v_paid_b := public.war_award(v_war.opponent_id,  v_pay_b);
  else
    v_paid_b := public.war_award(v_war.opponent_id,  v_pay_b);
    v_paid_a := public.war_award(v_war.initiator_id, v_pay_a);
  end if;

  -- What was actually paid, stored on the war. The client used to hardcode
  -- 30/15/8 and print it next to a balance it had not checked; with a cap that
  -- is not merely brittle, it is wrong every time somebody is capped. Same
  -- lesson as login_last_date: the server returns the field, the client does
  -- not infer it.
  update public.bid_wars set
    initiator_award = v_paid_a,
    opponent_award  = v_paid_b
  where id = p_war
  returning * into v_war;

  insert into public.notifications (user_id, actor_id, type, data)
  select t.uid, t.foe, 'bid_war_result',
         jsonb_build_object('username', coalesce(p.username, 'someone'),
                            'avatar_url', coalesce(p.avatar_url, ''),
                            'war_id', p_war,
                            'outcome', case when v_winner is null then 'draw'
                                            when v_winner = t.uid then 'won'
                                            else 'lost' end)
  from (values (v_war.initiator_id, v_war.opponent_id),
               (v_war.opponent_id,  v_war.initiator_id)) as t(uid, foe)
  join public.profiles p on p.id = t.foe;

  return v_war;
end;
$_$;


ALTER FUNCTION "public"."bid_war_submit"("p_war" "uuid", "p_bids" "jsonb") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."blitz_matches" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "initiator_id" "uuid" NOT NULL,
    "opponent_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'pending'::"text" NOT NULL,
    "initiator_score" integer,
    "opponent_score" integer,
    "initiator_streak" integer,
    "opponent_streak" integer,
    "initiator_correct" integer,
    "opponent_correct" integer,
    "winner_id" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_at" timestamp with time zone,
    "build_v" smallint DEFAULT 2 NOT NULL,
    CONSTRAINT "blitz_matches_status_check" CHECK (("status" = ANY (ARRAY['pending'::"text", 'resolved'::"text"])))
);


ALTER TABLE "public"."blitz_matches" OWNER TO "postgres";


COMMENT ON COLUMN "public"."blitz_matches"."build_v" IS 'Which client question-kind list this match was dealt from. Existing matches keep 1; new ones take the default. Mirrored by KINDS_V1 / KINDS_V2 in index.html.';



CREATE OR REPLACE FUNCTION "public"."blitz_create"("p_opponent" "uuid") RETURNS "public"."blitz_matches"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me uuid := auth.uid();
  m    public.blitz_matches;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_opponent is null or p_opponent = v_me then raise exception 'Pick somebody else'; end if;
  if not exists (select 1 from public.profiles where id = p_opponent) then
    raise exception 'No such player';
  end if;

  insert into public.blitz_matches (initiator_id, opponent_id)
  values (v_me, p_opponent)
  returning * into m;

  -- Server-side, so nobody can reroll until the questions look easy.
  insert into public.blitz_seeds (match_id, seed)
  values (m.id, (random() * 2147483647)::bigint);

  insert into public.notifications (user_id, actor_id, type, data)
  select p_opponent, v_me, 'blitz_challenge',
         jsonb_build_object('username', coalesce(p.username, 'someone'),
                            'avatar_url', coalesce(p.avatar_url, ''),
                            'match_id', m.id)
  from public.profiles p where p.id = v_me;

  return m;
end $$;


ALTER FUNCTION "public"."blitz_create"("p_opponent" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."blitz_record"("p_other" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me uuid := auth.uid();
  v_w integer; v_l integer; v_d integer; v_best integer;
begin
  if v_me is null or p_other is null then
    return jsonb_build_object('won', 0, 'lost', 0, 'drawn', 0);
  end if;
  select
    count(*) filter (where winner_id = v_me),
    count(*) filter (where winner_id = p_other),
    count(*) filter (where winner_id is null),
    max(case when initiator_id = v_me then initiator_score else opponent_score end)
  into v_w, v_l, v_d, v_best
  from public.blitz_matches
  where status = 'resolved'
    and ((initiator_id = v_me and opponent_id = p_other)
      or (initiator_id = p_other and opponent_id = v_me));
  return jsonb_build_object('won', coalesce(v_w,0), 'lost', coalesce(v_l,0),
                            'drawn', coalesce(v_d,0), 'best', coalesce(v_best,0));
end $$;


ALTER FUNCTION "public"."blitz_record"("p_other" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."blitz_start"("p_match" "uuid") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  m      public.blitz_matches;
  v_seed bigint;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into m from public.blitz_matches where id = p_match;
  if m.id is null then raise exception 'No such match'; end if;
  if v_me <> m.initiator_id and v_me <> m.opponent_id then raise exception 'Not your match'; end if;

  if (v_me = m.initiator_id and m.initiator_score is not null)
     or (v_me = m.opponent_id and m.opponent_score is not null) then
    raise exception 'You have already played this one';
  end if;

  select seed into v_seed from public.blitz_seeds where match_id = p_match;
  return v_seed;
end $$;


ALTER FUNCTION "public"."blitz_start"("p_match" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."blitz_submit"("p_match" "uuid", "p_score" integer, "p_streak" integer, "p_correct" integer) RETURNS "public"."blitz_matches"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  m       public.blitz_matches;
  v_first boolean;
  v_other uuid;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into m from public.blitz_matches where id = p_match for update;
  if m.id is null then raise exception 'No such match'; end if;
  if v_me <> m.initiator_id and v_me <> m.opponent_id then raise exception 'Not your match'; end if;

  -- Clamped rather than trusted. 3,600 is a flawless run — ten right, every
  -- one instant, the multiplier climbing the whole way — so anything above it
  -- is arithmetic that did not happen.
  p_score   := greatest(least(coalesce(p_score, 0), 4200), 0);
  p_streak  := greatest(least(coalesce(p_streak, 0), 10), 0);
  p_correct := greatest(least(coalesce(p_correct, 0), 10), 0);

  v_first := (v_me = m.initiator_id);
  if v_first and m.initiator_score is not null then raise exception 'You have already played this one'; end if;
  if not v_first and m.opponent_score is not null then raise exception 'You have already played this one'; end if;

  update public.blitz_matches set
    initiator_score   = case when v_first then p_score   else initiator_score   end,
    initiator_streak  = case when v_first then p_streak  else initiator_streak  end,
    initiator_correct = case when v_first then p_correct else initiator_correct end,
    opponent_score    = case when v_first then opponent_score    else p_score   end,
    opponent_streak   = case when v_first then opponent_streak   else p_streak  end,
    opponent_correct  = case when v_first then opponent_correct  else p_correct end
  where id = p_match
  returning * into m;

  v_other := case when v_first then m.opponent_id else m.initiator_id end;

  if m.initiator_score is not null and m.opponent_score is not null then
    update public.blitz_matches set
      status      = 'resolved',
      resolved_at = now(),
      winner_id   = case when initiator_score > opponent_score then initiator_id
                         when opponent_score > initiator_score then opponent_id
                         else null end
    where id = p_match
    returning * into m;

    -- Both told, because the one who played first is not on the page.
    insert into public.notifications (user_id, actor_id, type, data)
    select t.uid, t.foe, 'blitz_result',
           jsonb_build_object('username', coalesce(p.username, 'someone'),
                              'avatar_url', coalesce(p.avatar_url, ''),
                              'match_id', p_match,
                              'outcome', case when m.winner_id is null then 'draw'
                                              when m.winner_id = t.uid then 'won'
                                              else 'lost' end)
    from (values (m.initiator_id, m.opponent_id),
                 (m.opponent_id,  m.initiator_id)) as t(uid, foe)
    join public.profiles p on p.id = t.foe;
  else
    insert into public.notifications (user_id, actor_id, type, data)
    select v_other, v_me, 'blitz_turn',
           jsonb_build_object('username', coalesce(p.username, 'someone'),
                              'avatar_url', coalesce(p.avatar_url, ''),
                              'match_id', p_match,
                              'score', p_score)
    from public.profiles p where p.id = v_me;
  end if;

  return m;
end $$;


ALTER FUNCTION "public"."blitz_submit"("p_match" "uuid", "p_score" integer, "p_streak" integer, "p_correct" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."boost_profile_awards"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_rise     integer;
  v_eligible boolean := false;
  v_old_g    integer := 0;
  v_new_g    integer := 0;
  k          text;
begin
  -- A client may never write these two.
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then
      new.boost_until := null; new.streak_freeze_used_on := null;
    else
      new.boost_until := old.boost_until; new.streak_freeze_used_on := old.streak_freeze_used_on;
    end if;
    return new;
  end if;
  if tg_op <> 'UPDATE' then return new; end if;
  if old.boost_until is null or old.boost_until <= now() then return new; end if;
  v_rise := coalesce(new.discs, 0) - coalesce(old.discs, 0);
  if v_rise <= 0 then return new; end if;

  -- Ratings and Lore: the day's award counter moved (a new date restarts it).
  if (new.rating_awards_date is distinct from old.rating_awards_date and coalesce(new.rating_awards_count, 0) > 0)
     or (new.rating_awards_date = old.rating_awards_date and coalesce(new.rating_awards_count, 0) > coalesce(old.rating_awards_count, 0)) then
    v_eligible := true;
  end if;
  if (new.lore_awards_date is distinct from old.lore_awards_date and coalesce(new.lore_awards_count, 0) > 0)
     or (new.lore_awards_date = old.lore_awards_date and coalesce(new.lore_awards_count, 0) > coalesce(old.lore_awards_count, 0)) then
    v_eligible := true;
  end if;
  -- Minigames, summed across every key except Bid Wars.
  if jsonb_typeof(new.game_awards) = 'object' then
    for k in select jsonb_object_keys(new.game_awards) loop
      if k <> 'bidwar' then v_new_g := v_new_g + coalesce((new.game_awards ->> k)::integer, 0); end if;
    end loop;
  end if;
  if jsonb_typeof(old.game_awards) = 'object' and new.game_awards_date is not distinct from old.game_awards_date then
    for k in select jsonb_object_keys(old.game_awards) loop
      if k <> 'bidwar' then v_old_g := v_old_g + coalesce((old.game_awards ->> k)::integer, 0); end if;
    end loop;
  end if;
  if v_new_g > v_old_g then v_eligible := true; end if;
  -- Daily missions: one more mission claimed today.
  if (new.missions_date is distinct from old.missions_date and coalesce(cardinality(new.missions_claimed), 0) > 0)
     or (new.missions_date = old.missions_date and coalesce(cardinality(new.missions_claimed), 0) > coalesce(cardinality(old.missions_claimed), 0)) then
    v_eligible := true;
  end if;

  if v_eligible then new.discs := coalesce(new.discs, 0) + v_rise; end if;
  return new;
end $$;


ALTER FUNCTION "public"."boost_profile_awards"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."can_message"("p_recipient" "uuid") RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select auth.uid() is not null and p_recipient is not null and p_recipient <> auth.uid()
    and not exists (select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p_recipient)
         or (b.blocker_id = p_recipient and b.blocked_id = auth.uid()))
$$;


ALTER FUNCTION "public"."can_message"("p_recipient" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cert_rank"("p_tier" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select case p_tier
    when 'diamond'  then 4
    when 'platinum' then 3
    when 'gold'     then 2
    when 'silver'   then 1
    else 0 end;
$$;


ALTER FUNCTION "public"."cert_rank"("p_tier" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."cert_tier_for"("p_marks" integer, "p_owned" boolean) RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select case
    when not p_owned      then null
    when p_marks >= 13    then 'diamond'
    when p_marks >= 9     then 'platinum'
    when p_marks >= 6     then 'gold'
    when p_marks >= 4     then 'silver'
    else null end;
$$;


ALTER FUNCTION "public"."cert_tier_for"("p_marks" integer, "p_owned" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."client_errors_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  -- Definer (anon cannot read the table to count it), so current_user is the
  -- owner here; nothing server-side inserts crash reports, so apply to all.
  if (select count(*) from public.client_errors where created_at > now() - interval '1 minute') >= 120 then
    return null;
  end if;
  new.message := left(new.message, 2000);
  new.stack   := left(new.stack, 4000);
  new.source  := left(new.source, 500);
  new.url     := left(new.url, 500);
  new.agent   := left(new.agent, 300);
  return new;
end $$;


ALTER FUNCTION "public"."client_errors_guard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_buy_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  p public.profiles;
  v_key text := public.album_match_key(p_name, p_artist);
  v_dupe text;
  v_rated boolean;
begin
  if p_user is null or p_album_id is null then raise exception 'Missing album'; end if;
  if p_price is null or p_price < 0 then raise exception 'Bad price'; end if;

  select exists (
    select 1 from public.ratings r
     where r.user_id = p_user and r.kind = 'album'
       and (r.item_id = p_album_id
            or (v_key <> '' and public.album_match_key(r.data->>'name', r.data->>'artist') = v_key))
  ) into v_rated;
  if not v_rated then
    raise exception 'Rate a record before buying it';
  end if;

  if exists (select 1 from public.collection where user_id = p_user and album_id = p_album_id) then
    raise exception 'You already own that one';
  end if;

  if v_key <> '' then
    select name into v_dupe from public.collection
     where user_id = p_user and public.album_match_key(name, artist) = v_key
     limit 1;
    if v_dupe is not null then
      raise exception 'You already own % — it is on your shelf under its old catalogue id', v_dupe;
    end if;
  end if;

  select * into p from public.profiles where id = p_user for update;
  if p.id is null then raise exception 'No profile'; end if;
  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < p_price then
    raise exception 'That costs % Discs and you have %', p_price, coalesce(p.discs, 0);
  end if;

  insert into public.collection (user_id, album_id, name, artist, art, price)
  values (p_user, p_album_id, coalesce(p_name, 'Unknown'), p_artist, p_art, p_price);

  if not coalesce(p.is_admin, false) then
    update public.profiles set discs = discs - p_price where id = p_user returning * into p;
  end if;

  return jsonb_build_object(
    'ok', true, 'album_id', p_album_id, 'price', p_price,
    'discs', p.discs,
    'net_worth', (select coalesce(sum(price), 0) from public.collection where user_id = p_user),
    'owned', (select count(*) from public.collection where user_id = p_user));
end $$;


ALTER FUNCTION "public"."collection_buy_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_certs"("p_user" "uuid") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_out jsonb := '{}'::jsonb;
  r     record;
begin
  if p_user is null then return v_out; end if;
  for r in select album_id from public.collection where user_id = p_user loop
    v_out := v_out || jsonb_build_object(r.album_id, public.collection_marks(p_user, r.album_id));
  end loop;
  return v_out;
end $$;


ALTER FUNCTION "public"."collection_certs"("p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_claim_pick_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  p public.profiles;
  v_key text := public.album_match_key(p_name, p_artist);
  v_dupe text;
  v_rated boolean;
begin
  if p_user is null or p_album_id is null then raise exception 'Missing album'; end if;
  if p_price is null or p_price < 0 then raise exception 'Bad price'; end if;

  select exists (
    select 1 from public.ratings r
     where r.user_id = p_user and r.kind = 'album'
       and (r.item_id = p_album_id
            or (v_key <> '' and public.album_match_key(r.data->>'name', r.data->>'artist') = v_key))
  ) into v_rated;
  if not v_rated then
    raise exception 'Rate a record before buying it';
  end if;

  select * into p from public.profiles where id = p_user for update;
  if p.id is null then raise exception 'No profile'; end if;
  if coalesce(p.album_picks, 0) < 1 then raise exception 'You have no album picks left'; end if;

  if exists (select 1 from public.collection where user_id = p_user and album_id = p_album_id) then
    raise exception 'You already own that one — your pick is untouched';
  end if;
  if v_key <> '' then
    select name into v_dupe from public.collection
     where user_id = p_user and public.album_match_key(name, artist) = v_key
     limit 1;
    if v_dupe is not null then
      raise exception 'You already own % — your pick is untouched', v_dupe;
    end if;
  end if;

  insert into public.collection (user_id, album_id, name, artist, art, price, via_pick)
  values (p_user, p_album_id, coalesce(p_name, 'Unknown'), p_artist, p_art, p_price, true);

  update public.profiles set album_picks = album_picks - 1
   where id = p_user returning * into p;

  return jsonb_build_object(
    'ok', true, 'album_id', p_album_id, 'price', p_price, 'via_pick', true,
    'discs', p.discs, 'album_picks', p.album_picks,
    'net_worth', (select coalesce(sum(price), 0) from public.collection where user_id = p_user),
    'owned', (select count(*) from public.collection where user_id = p_user));
end $$;


ALTER FUNCTION "public"."collection_claim_pick_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_inscribe"("p_album" "text", "p_text" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  v_row  public.collection;
  v_tier text;
  v_txt  text := nullif(btrim(coalesce(p_text, '')), '');
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into v_row from public.collection where user_id = v_me and album_id = p_album;
  if v_row.user_id is null then raise exception 'You do not own that record'; end if;

  if v_txt is not null then
    v_tier := public.collection_marks(v_me, p_album) ->> 'tier';
    if public.cert_rank(v_tier) < public.cert_rank('gold') then
      raise exception 'An inscription needs Gold';
    end if;
    v_txt := left(v_txt, 80);
  end if;

  update public.collection set inscription = v_txt
   where user_id = v_me and album_id = p_album;
  return jsonb_build_object('ok', true, 'inscription', v_txt);
end $$;


ALTER FUNCTION "public"."collection_inscribe"("p_album" "text", "p_text" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_leaderboard"("p_limit" integer DEFAULT 25) RETURNS TABLE("user_id" "uuid", "username" "text", "avatar_url" "text", "net_worth" bigint, "owned" bigint, "level" integer)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select c.user_id, coalesce(pr.username, 'someone'), coalesce(pr.avatar_url, ''),
         sum(c.price)::bigint, count(*)::bigint, coalesce(pr.level, 1)
  from public.collection c
  join public.profiles pr on pr.id = c.user_id
  group by c.user_id, pr.username, pr.avatar_url, pr.level
  order by sum(c.price) desc
  limit greatest(1, least(coalesce(p_limit, 25), 100));
$$;


ALTER FUNCTION "public"."collection_leaderboard"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_marks"("p_user" "uuid", "p_album" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_row    public.collection;
  v_data   jsonb;
  v_hist   jsonb;
  v_len    integer := 0;
  v_marks  integer := 0;
  v_songs  integer := 0;
  v_lore   integer := 0;
  v_days   numeric := 0;
  v_span   numeric := 0;
  v_owned  boolean := false;
  v_tier   text;
  -- An anonymous caller is not you. `p_user = auth.uid()` alone is NULL here,
  -- and `not NULL` does not take the branch it looks like it takes.
  v_self   boolean := (auth.uid() is not null and p_user = auth.uid());
begin
  if p_user is null or p_album is null then
    return jsonb_build_object('marks', 0, 'tier', null, 'owned', false);
  end if;

  select * into v_row from public.collection
   where user_id = p_user and album_id = p_album;
  v_owned := v_row.user_id is not null;

  -- Cast, because `data` may be json rather than jsonb depending on how the
  -- core table was made by hand in the dashboard.
  select r.data::jsonb into v_data from public.ratings r
   where r.user_id = p_user and r.kind = 'album' and r.item_id = p_album;

  if v_data is not null then
    if (v_data ->> 'score') is not null then v_marks := v_marks + 1; end if;
    if coalesce(btrim(v_data ->> 'note'), '') <> '' then v_marks := v_marks + 1; end if;

    v_hist := v_data -> 'history';
    if v_hist is not null and jsonb_typeof(v_hist) = 'array' then
      v_len := jsonb_array_length(v_hist);
      if v_len >= 2 then
        v_span := ((v_hist -> (v_len - 1) ->> 't')::numeric - (v_hist -> 0 ->> 't')::numeric) / 86400000.0;
        if v_span >= 30 then v_marks := v_marks + 2; end if;
      end if;
      if v_len >= 3 then v_marks := v_marks + 1; end if;
    end if;
  end if;

  if v_owned then
    v_marks := v_marks + 2;
    v_days := extract(epoch from (now() - v_row.bought_at)) / 86400.0;
    if v_days >= 90  then v_marks := v_marks + 1; end if;
    if v_days >= 365 then v_marks := v_marks + 2; end if;
  end if;

  select count(*) into v_lore from public.lore_answers
   where user_id = p_user and item_id = p_album and coalesce(skipped, false) = false;
  v_marks := v_marks + least(v_lore, 2);

  select count(*) into v_songs from public.ratings r
   where r.user_id = p_user and r.kind = 'song' and (r.data::jsonb) ->> 'albumId' = p_album;
  if v_songs >= 3 then v_marks := v_marks + 1; end if;
  if v_songs >= 8 then v_marks := v_marks + 1; end if;

  v_tier := public.cert_tier_for(v_marks, v_owned);

  -- The award is public, the workings are not.
  if not v_self then
    return jsonb_build_object('marks', v_marks, 'tier', v_tier, 'owned', v_owned,
                              'finish', v_row.finish, 'inscription', v_row.inscription,
                              'master', coalesce(v_row.is_master, false));
  end if;

  return jsonb_build_object(
    'marks', v_marks, 'tier', v_tier, 'owned', v_owned,
    'finish', v_row.finish, 'owned_finishes', coalesce(v_row.owned_finishes, '{}'::text[]),
    'inscription', v_row.inscription, 'master', coalesce(v_row.is_master, false),
    'held_days', floor(v_days),
    'detail', jsonb_build_object(
      'rated',   (v_data ->> 'score') is not null,
      'note',    coalesce(btrim(v_data ->> 'note'), '') <> '',
      'turns',   greatest(v_len - 1, 0),
      'aged',    v_span >= 30,
      'owned',   v_owned,
      'held90',  v_days >= 90,
      'held365', v_days >= 365,
      'lore',    v_lore,
      'songs',   v_songs));
end $$;


ALTER FUNCTION "public"."collection_marks"("p_user" "uuid", "p_album" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_net_worth"("p_user" "uuid" DEFAULT "auth"."uid"()) RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'net_worth', coalesce(sum(price), 0),
    'owned', count(*),
    'best', (select jsonb_build_object('name', name, 'artist', artist, 'art', art, 'price', price)
               from public.collection where user_id = p_user order by price desc limit 1))
  from public.collection where user_id = p_user;
$$;


ALTER FUNCTION "public"."collection_net_worth"("p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_press"("p_album" "text", "p_finish" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_row   public.collection;
  v_cost  integer;
  v_needs text;
  v_cert  jsonb;
  v_tier  text;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select cost, needs into v_cost, v_needs from public.finish_spec(p_finish);
  if v_cost is null then raise exception 'No such finish'; end if;

  select * into v_row from public.collection where user_id = v_me and album_id = p_album for update;
  if v_row.user_id is null then raise exception 'You do not own that record'; end if;

  if p_finish = any(coalesce(v_row.owned_finishes, '{}'::text[])) then
    raise exception 'That finish is already on this record';
  end if;

  v_cert := public.collection_marks(v_me, p_album);
  v_tier := v_cert ->> 'tier';
  if public.cert_rank(v_tier) < public.cert_rank(v_needs) then
    raise exception 'That finish needs %, and this record is %', v_needs, coalesce(v_tier, 'uncertified');
  end if;

  select * into p from public.profiles where id = v_me for update;
  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'That costs % Discs', v_cost;
  end if;

  update public.profiles set
    discs = case when coalesce(is_admin, false) then discs else coalesce(discs, 0) - v_cost end
  where id = v_me
  returning * into p;

  update public.collection set
    owned_finishes = array_append(coalesce(owned_finishes, '{}'::text[]), p_finish),
    finish         = p_finish
  where user_id = v_me and album_id = p_album
  returning * into v_row;

  return jsonb_build_object('ok', true, 'finish', v_row.finish,
                            'owned_finishes', v_row.owned_finishes,
                            'spent', v_cost, 'discs', p.discs,
                            'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $$;


ALTER FUNCTION "public"."collection_press"("p_album" "text", "p_finish" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_sell"("p_album_id" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  v_row  public.collection;
  v_back bigint;
  p      public.profiles;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into v_row from public.collection
   where user_id = v_me and album_id = p_album_id for update;
  if v_row.album_id is null then raise exception 'You do not own that'; end if;
  if coalesce(v_row.via_pick, false) then
    raise exception 'That one was a Mythic pick — it is yours to keep, not to sell';
  end if;
  delete from public.collection where user_id = v_me and album_id = p_album_id;
  if not found then raise exception 'You do not own that'; end if;
  v_back := floor(v_row.price * 0.7);
  update public.profiles set discs = coalesce(discs, 0) + v_back
   where id = v_me returning * into p;
  return jsonb_build_object(
    'ok', true, 'album_id', p_album_id, 'refund', v_back, 'paid', v_row.price,
    'discs', p.discs,
    'net_worth', (select coalesce(sum(price), 0) from public.collection where user_id = v_me),
    'owned', (select count(*) from public.collection where user_id = v_me));
end $$;


ALTER FUNCTION "public"."collection_sell"("p_album_id" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_set_finish"("p_album" "text", "p_finish" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me  uuid := auth.uid();
  v_row public.collection;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into v_row from public.collection where user_id = v_me and album_id = p_album;
  if v_row.user_id is null then raise exception 'You do not own that record'; end if;
  if p_finish is not null and not (p_finish = any(coalesce(v_row.owned_finishes, '{}'::text[]))) then
    raise exception 'You have not pressed that finish onto this record';
  end if;

  update public.collection set finish = p_finish
   where user_id = v_me and album_id = p_album
   returning * into v_row;
  return jsonb_build_object('ok', true, 'finish', v_row.finish);
end $$;


ALTER FUNCTION "public"."collection_set_finish"("p_album" "text", "p_finish" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."collection_set_master"("p_album" "text", "p_on" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  v_row  public.collection;
  v_tier text;
  v_n    integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into v_row from public.collection where user_id = v_me and album_id = p_album for update;
  if v_row.user_id is null then raise exception 'You do not own that record'; end if;

  if p_on then
    v_tier := public.collection_marks(v_me, p_album) ->> 'tier';
    if v_tier is distinct from 'diamond' then
      raise exception 'Only a Diamond record can be one of your Masters';
    end if;
    select count(*) into v_n from public.collection
     where user_id = v_me and is_master and album_id <> p_album;
    if v_n >= 3 then raise exception 'You already have three Masters. Retire one first.'; end if;
  end if;

  update public.collection set is_master = coalesce(p_on, false)
   where user_id = v_me and album_id = p_album;

  select count(*) into v_n from public.collection where user_id = v_me and is_master;
  return jsonb_build_object('ok', true, 'master', coalesce(p_on, false), 'masters', v_n);
end $$;


ALTER FUNCTION "public"."collection_set_master"("p_album" "text", "p_on" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."crate_feed_guard"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare p public.profiles;
begin
  select * into p from public.profiles where id = new.user_id;
  if p.id is not null and coalesce(p.ratings_visibility, 'public') <> 'public' then return null; end if;
  if p.id is not null then
    new.username := coalesce(p.username, 'user_' || left(new.user_id::text, 8));
    new.avatar_url := coalesce(p.avatar_url, '');
  end if;
  if public.is_abusive_text(new.note) then new.note := ''; end if;
  new.album_name := left(new.album_name, 300);
  new.album_artist := left(new.album_artist, 300);
  -- Only the catalogue CDNs the app draws from are kept as sleeves.
  if coalesce(new.album_art, '') !~ '^https://(cdn-images\.dzcdn\.net|e-cdns-images\.dzcdn\.net|i\.scdn\.co|is[0-9]+-ssl\.mzstatic\.com)/[^\s''"()\\<>]*$' then
    new.album_art := '';
  end if;
  return new;
end $_$;


ALTER FUNCTION "public"."crate_feed_guard"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."crate_feed_row_cap"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if current_user <> 'authenticated' then return new; end if;   -- definer paths pass
  if exists (select 1 from public.crate_feed f where f.user_id = new.user_id and f.album_id = new.album_id) then
    return new;
  end if;
  if public.rating_insert_allowed(new.user_id, 'feed') then return new; end if;
  return null;
end $$;


ALTER FUNCTION "public"."crate_feed_row_cap"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."daily_missions_claim"("p_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  p public.profiles;
  v_status jsonb;
  v_mission jsonb;
  v_reward integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.missions_date is distinct from v_today then
    p.missions_date := v_today;
    p.missions_claimed := '{}'::text[];
  end if;

  if p_key = any(p.missions_claimed) then
    raise exception 'Already claimed today';
  end if;

  -- Re-derives progress itself rather than trusting the status call the
  -- client just made — the same posture wallet_buy takes with a price.
  v_status := public.daily_missions_status();
  select m into v_mission from jsonb_array_elements(v_status -> 'missions') m
   where m ->> 'key' = p_key;
  if v_mission is null then raise exception 'Unknown mission'; end if;
  if not (v_mission ->> 'done')::boolean then raise exception 'Not done yet'; end if;

  v_reward := (v_mission ->> 'reward')::integer;
  p.missions_claimed := p.missions_claimed || p_key;

  update public.profiles set
    discs = discs + v_reward,
    missions_date = p.missions_date,
    missions_claimed = p.missions_claimed
  where id = v_me
  returning * into p;

  return jsonb_build_object('ok', true, 'key', p_key, 'reward', v_reward, 'discs', p.discs);
end $$;


ALTER FUNCTION "public"."daily_missions_claim"("p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."daily_missions_defs"() RETURNS TABLE("key" "text", "label" "text", "target" integer, "reward" integer)
    LANGUAGE "sql" IMMUTABLE
    AS $$
  values
    ('rank3',   'Rank 3 albums today',        3, 2500),
    ('buy1',    'Buy a record',                1, 2000),
    ('game1',   'Play a minigame',             1, 1500),
    ('songs5',  'Rate 5 songs today',          5, 1500),
    ('lore1',   'Answer 5 Lore questions',     5, 1500),
    ('login1',  'Open the app',                1, 1000)
$$;


ALTER FUNCTION "public"."daily_missions_defs"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."daily_missions_status"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me uuid := auth.uid();
  v_today date := (now() at time zone 'utc')::date;
  p public.profiles;
  v_claimed text[];
  v_rank3 integer; v_buy1 integer; v_game1 integer; v_songs5 integer; v_lore1 integer; v_login1 integer;
  d record;
  out jsonb := '[]'::jsonb;
  v_progress integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me;
  v_claimed := case when p.missions_date is distinct from v_today then '{}'::text[] else coalesce(p.missions_claimed, '{}'::text[]) end;

  select count(distinct item_id) into v_rank3 from public.ratings
   where user_id = v_me and kind = 'album' and updated_at::date = v_today;
  select count(*) into v_buy1 from public.collection
   where user_id = v_me and bought_at::date = v_today;
  select case when p.game_awards_date = v_today and coalesce(p.game_awards, '{}'::jsonb) <> '{}'::jsonb then 1 else 0 end into v_game1;
  select count(distinct item_id) into v_songs5 from public.ratings
   where user_id = v_me and kind = 'song' and updated_at::date = v_today;
  select count(*) into v_lore1 from public.lore_answers
   where user_id = v_me and created_at::date = v_today;
  select case when p.login_last_date = v_today then 1 else 0 end into v_login1;

  for d in select * from public.daily_missions_defs() loop
    v_progress := case d.key
      when 'rank3'  then v_rank3
      when 'buy1'   then v_buy1
      when 'game1'  then v_game1
      when 'songs5' then v_songs5
      when 'lore1'  then v_lore1
      when 'login1' then v_login1
      else 0 end;
    out := out || jsonb_build_object(
      'key', d.key, 'label', d.label, 'target', d.target, 'reward', d.reward,
      'progress', least(v_progress, d.target),
      'done', v_progress >= d.target,
      'claimed', d.key = any(v_claimed));
  end loop;

  return jsonb_build_object('date', v_today, 'missions', out, 'claimed', v_claimed);
end $$;


ALTER FUNCTION "public"."daily_missions_status"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."daily_row_cap"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_user uuid;
begin
  if current_user <> 'authenticated' then return new; end if;   -- definer paths pass
  v_user := (to_jsonb(new) ->> tg_argv[2])::uuid;
  if public.rating_insert_allowed(v_user, tg_argv[0]) then return new; end if;
  if tg_argv[1] = 'raise' then raise exception 'Daily limit reached, try again tomorrow' using errcode = 'P0429'; end if;
  return null;
end $$;


ALTER FUNCTION "public"."daily_row_cap"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."delete_my_data"() RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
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
    ['suggestions','user_id'], ['liked_songs','user_id']
  ];
  i int;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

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
$_$;


ALTER FUNCTION "public"."delete_my_data"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."find_user_by_username"("uname" "text") RETURNS TABLE("id" "uuid", "username" "text", "bio" "text", "avatar_url" "text", "top3" "jsonb")
    LANGUAGE "sql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  select id, username, bio, avatar_url, top3
  from public.profiles
  where lower(username) = lower(uname)
  limit 1;
$$;


ALTER FUNCTION "public"."find_user_by_username"("uname" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."finish_spec"("p_key" "text") RETURNS TABLE("cost" integer, "needs" "text")
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select f.cost, f.needs from (values
    ('silverleaf',   8000, 'silver'),
    ('goldplate',   25000, 'gold'),
    ('platinum',    60000, 'platinum'),
    ('holo',        75000, 'platinum'),
    ('prism',      150000, 'diamond')
  ) as f(key, cost, needs) where f.key = p_key;
$$;


ALTER FUNCTION "public"."finish_spec"("p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_board"("p_game" "text", "p_mode" "text", "p_artist" "text" DEFAULT '*'::"text", "p_day" integer DEFAULT '-1'::integer, "p_friends" boolean DEFAULT false, "p_limit" integer DEFAULT 50) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  v_rows jsonb;
  v_mine public.game_bests;
  v_rank jsonb;
  v_akey text := coalesce(nullif(p_artist, ''), '*');
  v_day  integer := coalesce(p_day, -1);
  -- NULL means signed out, and a signed-out reader has no friends board: say
  -- so explicitly rather than letting `user_id = NULL` decide it.
  v_fr   boolean := coalesce(p_friends, false) and v_me is not null;
begin
  if coalesce(p_friends, false) and v_me is null then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'me', null);
  end if;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  select coalesce(jsonb_agg(x order by x.rk), '[]'::jsonb) into v_rows from (
    select b.user_id, b.score, b.elapsed_ms, b.artist_label, b.achieved_at,
           p.username, p.avatar_url,
           row_number() over (order by b.score desc, b.elapsed_ms asc, b.achieved_at asc) as rk
    from public.game_bests b
    left join public.profiles p on p.id = b.user_id
    where b.game = p_game and b.mode = p_mode and b.artist_key = v_akey and b.day = v_day
      and (not v_fr or b.user_id = v_me
           or b.user_id in (select f.following_id from public.follows f where f.follower_id = v_me))
    order by b.score desc, b.elapsed_ms asc, b.achieved_at asc
    limit p_limit) x;

  if v_me is not null then
    select * into v_mine from public.game_bests
      where game = p_game and mode = p_mode and artist_key = v_akey and day = v_day and user_id = v_me;
  end if;
  if v_mine.user_id is not null then
    v_rank := public._game_rank(p_game, p_mode, v_akey, v_day, v_mine.score, v_mine.elapsed_ms, v_me, v_fr);
  else
    v_rank := public._game_rank(p_game, p_mode, v_akey, v_day, 2147483647, 0, v_me, v_fr);
    v_rank := jsonb_build_object('rank', null, 'total', (v_rank->>'total')::int);
  end if;

  return jsonb_build_object('rows', v_rows, 'total', v_rank->'total',
    'me', case when v_mine.user_id is null then null else jsonb_build_object(
      'rank', v_rank->'rank', 'score', v_mine.score, 'elapsed_ms', v_mine.elapsed_ms,
      'artist_label', v_mine.artist_label) end);
end $$;


ALTER FUNCTION "public"."game_board"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_friends" boolean, "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_board_artists"("p_game" "text", "p_mode" "text", "p_q" "text" DEFAULT ''::"text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select coalesce(jsonb_agg(jsonb_build_object('key', a.artist_key, 'label', a.label, 'players', a.n) order by a.n desc, a.label), '[]'::jsonb)
  from (
    select artist_key, max(artist_label) as label, count(*) as n
    from public.game_bests
    where game = p_game and mode = p_mode and day = -1 and artist_key <> '*'
      and (coalesce(p_q, '') = '' or artist_label ilike '%' || replace(replace(replace(p_q, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    group by artist_key
    order by count(*) desc, max(artist_label)
    limit 12) a
$$;


ALTER FUNCTION "public"."game_board_artists"("p_game" "text", "p_mode" "text", "p_q" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_finish"("p_run" "uuid", "p_result" "jsonb") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  v_run   public.game_runs;
  v_spec  jsonb;
  v_ms    integer;
  v_score integer;
  v_akey  text; v_day integer;
  v_prev  public.game_bests;
  v_best  public.game_bests;
  v_pb    boolean := false;
  v_main  jsonb; v_all jsonb;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  select * into v_run from public.game_runs where id = p_run and user_id = v_me for update;
  if not found then return jsonb_build_object('error', 'unknown_run'); end if;
  if v_run.status <> 'open' then return jsonb_build_object('error', 'already_finished'); end if;
  v_spec := public.game_spec(v_run.game, v_run.mode);
  v_ms := least(extract(epoch from (now() - v_run.started_at)) * 1000, 2000000000)::integer;
  if v_ms > (v_spec->>'max_ms')::integer then
    update public.game_runs set status = 'void', finished_at = now(), elapsed_ms = v_ms where id = p_run;
    return jsonb_build_object('error', 'expired');
  end if;

  begin
    v_score := public.game_score(v_run.game, v_run.mode, p_result, v_ms, v_me, v_run.day);
  exception when others then
    update public.game_runs set status = 'void', finished_at = now(), elapsed_ms = v_ms,
      detail = jsonb_build_object('rejected', sqlerrm, 'result', p_result) where id = p_run;
    return jsonb_build_object('error', 'rejected', 'reason', sqlerrm);
  end;

  update public.game_runs set status = 'done', finished_at = now(), elapsed_ms = v_ms,
    score = v_score, detail = p_result where id = p_run;

  v_akey := coalesce(v_run.artist_key, '*');
  v_day  := coalesce(v_run.day, -1);
  select * into v_prev from public.game_bests
    where game = v_run.game and mode = v_run.mode and artist_key = v_akey and day = v_day and user_id = v_me;
  if v_score > 0 then
    perform public._game_keep_best(v_run, v_akey, v_day, v_score, v_ms);
    if v_akey <> '*' or v_day <> -1 then perform public._game_keep_best(v_run, '*', -1, v_score, v_ms); end if;
    v_pb := v_prev.user_id is null or v_score > v_prev.score or (v_score = v_prev.score and v_ms < v_prev.elapsed_ms);
  end if;

  select * into v_best from public.game_bests
    where game = v_run.game and mode = v_run.mode and artist_key = v_akey and day = v_day and user_id = v_me;
  if v_best.user_id is not null then
    v_main := public._game_rank(v_run.game, v_run.mode, v_akey, v_day, v_best.score, v_best.elapsed_ms, v_me, false);
  end if;
  if v_akey <> '*' or v_day <> -1 then
    select * into v_best from public.game_bests
      where game = v_run.game and mode = v_run.mode and artist_key = '*' and day = -1 and user_id = v_me;
    if v_best.user_id is not null then
      v_all := public._game_rank(v_run.game, v_run.mode, '*', -1, v_best.score, v_best.elapsed_ms, v_me, false);
    end if;
    select * into v_best from public.game_bests
      where game = v_run.game and mode = v_run.mode and artist_key = v_akey and day = v_day and user_id = v_me;
  end if;

  return jsonb_build_object(
    'score', v_score, 'elapsed_ms', v_ms, 'pb', v_pb,
    'best_score', v_best.score, 'best_ms', v_best.elapsed_ms,
    'rank', v_main->'rank', 'total', v_main->'total',
    'overall_rank', v_all->'rank', 'overall_total', v_all->'total',
    'artist_key', v_akey, 'day', v_day, 'game', v_run.game, 'mode', v_run.mode);
end $$;


ALTER FUNCTION "public"."game_finish"("p_run" "uuid", "p_result" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_play_cap"("p_game" "text") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select case p_game
    when 'higherlower' then 3
    else null
  end;
$$;


ALTER FUNCTION "public"."game_play_cap"("p_game" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_plays_left"("p_game" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_today date := (now() at time zone 'utc')::date;
  v_cap   integer := public.game_play_cap(p_game);
  v_used  integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into p from public.profiles where id = v_me;
  if p.id is null then raise exception 'No profile'; end if;

  -- A counter from yesterday is a counter of zero. Nothing is written here;
  -- the reset happens for real on the next game_start_run.
  v_used := case when p.game_plays_date is distinct from v_today then 0
                 else coalesce((p.game_plays ->> p_game)::integer, 0) end;

  return jsonb_build_object(
    'game',      p_game,
    'date',      v_today,
    'used',      v_used,
    'cap',       v_cap,
    'remaining', case when v_cap is null then null else greatest(v_cap - v_used, 0) end
  );
end;
$$;


ALTER FUNCTION "public"."game_plays_left"("p_game" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_score"("p_game" "text", "p_mode" "text", "p_r" "jsonb", "p_ms" integer, "p_user" "uuid", "p_day" integer) RETURNS integer
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  c int; near int; pool int; g int; s int; n int; k int; letters int;
  par numeric; diff numeric; f numeric; speed numeric;
begin
  p_r := coalesce(p_r, '{}'::jsonb);

  -- Five rounds on one artist's records. Accuracy first (1,000 a round; a
  -- year within one is 700), then speed against a par per game worth at most
  -- 300 a CORRECT round — so a fast wrong run gains nothing and speed tops out
  -- at 23% of the ceiling. Difficulty by game, and the pool factor is what
  -- makes the overall board fair across artists: naming one of five albums
  -- is easier than one of forty, so a small discography is worth less.
  if p_game in ('cover','coverx','tracklist','year') then
    c    := least(greatest(coalesce((p_r->>'correct')::int, 0), 0), 5);
    near := case when p_game = 'year' then least(greatest(coalesce((p_r->>'near')::int, 0), 0), c) else 0 end;
    pool := least(greatest(coalesce((p_r->>'pool')::int, 5), 5), 200);
    if p_ms < 7500 then raise exception 'too fast'; end if;
    par  := case p_game when 'coverx' then 15000 when 'tracklist' then 18000 when 'year' then 10000 else 12000 end;
    diff := case p_game when 'coverx' then 1.35 when 'tracklist' then 1.2 when 'year' then 1.1 else 1.0 end;
    f    := least(1.0, 0.55 + 0.45 * ln(pool) / ln(20));
    speed := greatest(0, least(1, (par * 5 - p_ms) / (par * 5 - 7500)));
    return round(((c - near) * 1000 + near * 700 + 300 * c * speed) * diff * f);
  end if;

  -- Wordle-shaped dailies: guesses decide it, time only separates equals —
  -- the most speed can add (500 / 400) is less than one guess (1,000).
  if p_game = 'drop' then
    g := (p_r->>'guesses')::int;
    if g is null or g < 1 or g > 6 then raise exception 'bad guesses'; end if;
    if not coalesce((p_r->>'solved')::boolean, false) then return 0; end if;
    if p_ms < g * 1500 then raise exception 'too fast'; end if;
    return (7 - g) * 1000 + round(500 * greatest(0, least(1, (600000 - p_ms) / 570000.0)));
  end if;

  -- Earworm also rewards a longer title (more letters to find) and charges
  -- for the hint.
  if p_game = 'earworm' then
    g := (p_r->>'guesses')::int;
    letters := least(greatest(coalesce((p_r->>'letters')::int, 1), 1), 40);
    if g is null or g < 1 or g > 6 then raise exception 'bad guesses'; end if;
    if not coalesce((p_r->>'solved')::boolean, false) then return 0; end if;
    if p_ms < g * 2000 then raise exception 'too fast'; end if;
    return (7 - g) * 1000 + least(letters, 15) * 20
         - case when coalesce((p_r->>'hinted')::boolean, false) then 400 else 0 end
         + round(400 * greatest(0, least(1, (600000 - p_ms) / 570000.0)));
  end if;

  -- Cover Fire already scores speed, streak and RISK in the round; the server
  -- holds it to what ten rounds can make (4,200, the blitz_submit ceiling)
  -- and to what that many right answers can make.
  if p_game = 'blitz' then
    s := coalesce((p_r->>'score')::int, -1);
    c := coalesce((p_r->>'correct')::int, -1);
    if s < 0 or s > 4200 or c < 0 or c > 10 then raise exception 'out of range'; end if;
    if s > c * 600 + 600 then raise exception 'score exceeds answers'; end if;
    if p_ms < 9000 then raise exception 'too fast'; end if;
    return s;
  end if;

  -- Recall's daily is already scored server-side by recall_submit; the board
  -- takes that number and nothing the browser says.
  if p_game = 'recall' and p_mode = 'daily' then
    select r.score into s from public.recall_results r
      where r.user_id = p_user and r.mode = 'daily' and r.day = p_day and r.verified;
    if not found then raise exception 'no daily result'; end if;
    return coalesce(s, 0);
  end if;

  if p_game = 'recall' then   -- endless: at most 1,000 + a 500 streak bonus a song
    s := coalesce((p_r->>'score')::int, -1);
    n := coalesce((p_r->>'played')::int, -1);
    k := coalesce((p_r->>'songs')::int, -1);
    if s < 0 or n < 1 or n > 500 or k < 0 or k > n then raise exception 'out of range'; end if;
    if s > k * 1500 then raise exception 'score exceeds songs'; end if;
    if p_ms < n * 1000 then raise exception 'too fast'; end if;
    return s;
  end if;

  -- Higher or Lower: only the streak is taken; the points are recomputed with
  -- the game's own multiplier (x1, x1.5, x2 ... every three in a row).
  if p_game = 'higherlower' then
    n := coalesce((p_r->>'streak')::int, -1);
    if n < 0 or n > least(2000, (select count(*) from public.ratings where user_id = p_user and kind = 'album')) then raise exception 'out of range'; end if;
    if p_ms < n * 700 then raise exception 'too fast'; end if;
    select coalesce(sum(round(10 * (1 + floor(i / 3.0) * 0.5))), 0)::int into s from generate_series(0, n - 1) i;
    return s;
  end if;

  raise exception 'unknown game';
end $$;


ALTER FUNCTION "public"."game_score"("p_game" "text", "p_mode" "text", "p_r" "jsonb", "p_ms" integer, "p_user" "uuid", "p_day" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_spec"("p_game" "text", "p_mode" "text") RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select (case
    when p_game in ('cover','coverx','tracklist','year') and p_mode = 'artist'
      then '{"artist":true,"daily":false,"max_ms":3600000}'
    when p_game = 'drop' and p_mode in ('album','song')
      then '{"artist":false,"daily":true,"max_ms":129600000}'
    when p_game = 'earworm' and p_mode = 'daily'
      then '{"artist":false,"daily":true,"max_ms":129600000}'
    when p_game = 'blitz' and p_mode = 'daily'
      then '{"artist":false,"daily":true,"max_ms":3600000}'
    when p_game = 'blitz' and p_mode = 'solo'
      then '{"artist":false,"daily":false,"max_ms":3600000}'
    when p_game = 'recall' and p_mode = 'daily'
      then '{"artist":false,"daily":true,"max_ms":129600000}'
    -- 12.5h: the client resumes a paused run for up to 12 hours (LIVE_TTL).
    when p_game = 'recall' and p_mode = 'endless'
      then '{"artist":false,"daily":false,"max_ms":45000000}'
    when p_game = 'higherlower' and p_mode = 'streams'
      then '{"artist":false,"daily":false,"max_ms":7200000}'
  end)::jsonb
$$;


ALTER FUNCTION "public"."game_spec"("p_game" "text", "p_mode" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_start"("p_game" "text", "p_mode" "text", "p_artist_key" "text" DEFAULT NULL::"text", "p_artist_label" "text" DEFAULT NULL::"text", "p_day" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  v_spec  jsonb := public.game_spec(p_game, p_mode);
  v_today integer := ((now() at time zone 'utc')::date - date '2020-01-01');
  v_daily boolean;
  v_key   text; v_label text;
  v_row   public.game_runs;
  v_n     integer;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  if v_spec is null then return jsonb_build_object('error', 'unknown_game'); end if;
  v_daily := (v_spec->>'daily')::boolean;
  -- Days are the client's local date (as every daily here counts them), so
  -- one either side of UTC is allowed and nothing further.
  if v_daily and (p_day is null or p_day < v_today - 1 or p_day > v_today + 1) then
    return jsonb_build_object('error', 'bad_day');
  end if;
  if (v_spec->>'artist')::boolean then
    v_key   := nullif(left(btrim(coalesce(p_artist_key, '')), 120), '');
    v_label := nullif(left(btrim(coalesce(p_artist_label, '')), 120), '');
    if v_key is null or v_key = '*' then return jsonb_build_object('error', 'artist_required'); end if;
  end if;

  select count(*) into v_n from public.game_runs
    where user_id = v_me and game = p_game and started_at > now() - interval '1 hour';
  if v_n >= 60 then return jsonb_build_object('error', 'rate_limited'); end if;

  if v_daily then
    insert into public.game_runs (user_id, game, mode, day)
      values (v_me, p_game, p_mode, p_day)
      on conflict (user_id, game, mode, day) where day is not null do nothing
      returning * into v_row;
    if v_row.id is null then
      select * into v_row from public.game_runs
        where user_id = v_me and game = p_game and mode = p_mode and day = p_day;
      -- The daily clock runs from when you first saw the puzzle; reopening
      -- resumes it rather than resetting it.
      if v_row.status = 'open' then
        return jsonb_build_object('id', v_row.id, 'started_at', v_row.started_at, 'now', now(), 'resumed', true);
      end if;
      return jsonb_build_object('error', 'already_played', 'score', v_row.score, 'elapsed_ms', v_row.elapsed_ms);
    end if;
  else
    update public.game_runs set status = 'void'
      where user_id = v_me and game = p_game and status = 'open' and day is null;
    insert into public.game_runs (user_id, game, mode, artist_key, artist_label)
      values (v_me, p_game, p_mode, v_key, v_label)
      returning * into v_row;
  end if;
  return jsonb_build_object('id', v_row.id, 'started_at', v_row.started_at, 'now', now());
end $$;


ALTER FUNCTION "public"."game_start"("p_game" "text", "p_mode" "text", "p_artist_key" "text", "p_artist_label" "text", "p_day" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."game_start_run"("p_game" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_today date := (now() at time zone 'utc')::date;
  v_cap   integer := public.game_play_cap(p_game);
  v_used  integer;
  v_ok    boolean;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.game_plays_date is distinct from v_today then
    p.game_plays_date := v_today;
    p.game_plays := '{}'::jsonb;
  end if;

  v_used := coalesce((p.game_plays ->> p_game)::integer, 0);
  v_ok   := v_cap is null or v_used < v_cap;

  if v_ok then
    v_used := v_used + 1;
    p.game_plays := p.game_plays || jsonb_build_object(p_game, v_used);
  end if;

  -- Written even when refused, so a stale date from yesterday is cleared the
  -- first time somebody asks rather than sitting there until they earn.
  update public.profiles set
    game_plays_date = p.game_plays_date,
    game_plays      = p.game_plays
  where id = v_me;

  return jsonb_build_object(
    'game',      p_game,
    'date',      v_today,
    'allowed',   v_ok,
    'used',      v_used,
    'cap',       v_cap,
    'remaining', case when v_cap is null then null else greatest(v_cap - v_used, 0) end
  );
end;
$$;


ALTER FUNCTION "public"."game_start_run"("p_game" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."grooves" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "name" "text" NOT NULL,
    "owner_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."grooves" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."groove_create"("p_name" "text") RETURNS "public"."grooves"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  g public.grooves;
  nm text := btrim(coalesce(p_name, ''));
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if nm = '' then raise exception 'a groove needs a name'; end if;

  insert into public.grooves (name, owner_id)
  values (left(nm, 40), auth.uid())
  returning * into g;

  perform set_config('vinall.role_ok', '1', true);
  insert into public.groove_members (groove_id, user_id, status, role)
  values (g.id, auth.uid(), 'member', 'president');
  perform set_config('vinall.role_ok', '0', true);

  return g;
end $$;


ALTER FUNCTION "public"."groove_create"("p_name" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."groove_is_leader"("p_groove" "uuid", "p_user" "uuid" DEFAULT "auth"."uid"()) RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from public.groove_members
     where groove_id = p_groove
       and user_id = p_user
       and status = 'member'
       and role in ('president', 'vp')
  );
$$;


ALTER FUNCTION "public"."groove_is_leader"("p_groove" "uuid", "p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."groove_remove_member"("p_groove" "uuid", "p_user" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if not public.groove_is_leader(p_groove) then
    raise exception 'only a president or vice president can remove someone';
  end if;
  if public.groove_role_of(p_groove, p_user) = 'president' then
    raise exception 'the president cannot be removed';
  end if;
  if p_user = auth.uid() then
    raise exception 'use leave instead';
  end if;

  delete from public.groove_members
   where groove_id = p_groove and user_id = p_user;
end $$;


ALTER FUNCTION "public"."groove_remove_member"("p_groove" "uuid", "p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."groove_role_of"("p_groove" "uuid", "p_user" "uuid" DEFAULT "auth"."uid"()) RETURNS "text"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select role from public.groove_members
   where groove_id = p_groove and user_id = p_user;
$$;


ALTER FUNCTION "public"."groove_role_of"("p_groove" "uuid", "p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."groove_set_role"("p_groove" "uuid", "p_user" "uuid", "p_role" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  if p_role not in ('vp', 'member') then
    raise exception 'role must be vp or member';
  end if;
  if not public.groove_is_leader(p_groove) then
    raise exception 'only a president or vice president can change roles';
  end if;
  if public.groove_role_of(p_groove, p_user) = 'president' then
    raise exception 'the president cannot be changed';
  end if;
  if not exists (
    select 1 from public.groove_members
     where groove_id = p_groove and user_id = p_user and status = 'member'
  ) then
    raise exception 'that person is not a member of this groove';
  end if;

  perform set_config('vinall.role_ok', '1', true);
  update public.groove_members
     set role = p_role
   where groove_id = p_groove and user_id = p_user;
  perform set_config('vinall.role_ok', '0', true);
end $$;


ALTER FUNCTION "public"."groove_set_role"("p_groove" "uuid", "p_user" "uuid", "p_role" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_client_notification"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare f jsonb;
begin
  if current_user <> 'authenticated' then return new; end if;
  if new.type not in ('follow', 'suggestion', 'groove_invite', 'review_like', 'rated_too') then
    raise exception 'notification type not allowed';
  end if;
  if not public.can_message(new.user_id) then return null; end if;   -- self or blocked: dropped silently
  f := coalesce(public.notification_guard_facts(new.actor_id, new.data ->> 'groove_id'), '{}'::jsonb);
  if (f ->> 'sent_last_hour')::int >= 60 then raise exception 'too many notifications'; end if;
  new.data := coalesce(new.data, '{}'::jsonb)
    || jsonb_build_object('username', coalesce(f ->> 'username', 'someone'), 'avatar_url', coalesce(f ->> 'avatar_url', ''));
  if new.type = 'groove_invite' then
    new.data := new.data || jsonb_build_object('groove_name', coalesce(f ->> 'groove_name', ''));
  end if;
  if jsonb_typeof(new.data -> 'item') = 'object' then
    new.data := jsonb_set(new.data, '{item}', (new.data -> 'item') || jsonb_build_object(
      'name', left(coalesce(new.data #>> '{item,name}', ''), 120),
      'artist', left(coalesce(new.data #>> '{item,artist}', ''), 120)));
    if public.is_abusive_text(new.data #>> '{item,name}') or public.is_abusive_text(new.data #>> '{item,artist}') then
      raise exception 'abusive text';
    end if;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."guard_client_notification"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_deleted_rating"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if exists (select 1 from public.rating_deletions d where d.user_id = new.user_id
    and d.kind = new.kind and d.item_id = new.item_id
    and public.rating_item_stamp(new.data::jsonb) <= d.deleted_ms) then
    return null; -- old clients may bulk-upsert; skip stale rows, keep fresh ones
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."guard_deleted_rating"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."guard_rating_state"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_kind text;
begin
  v_kind := case new.key when 'crate_albums_v1' then 'album' when 'crate_songs_v1' then 'song' end;
  if v_kind is null then return new; end if;
  if jsonb_typeof(new.value::jsonb) <> 'object' then raise exception 'bad rating state'; end if;
  -- Merge with what is stored: per item, the newer copy wins (ties go to the
  -- push), and an item the push did not carry is kept. Removal is only ever by
  -- tombstone, applied below.
  if tg_op = 'UPDATE' and old.value is not null and jsonb_typeof(old.value::jsonb) = 'object' then
    new.value := coalesce((select jsonb_object_agg(x.k, x.v) from (
      select coalesce(n.key, o.key) as k,
             case when n.key is null then o.value
                  when o.key is null then n.value
                  when public.rating_item_stamp(o.value) > public.rating_item_stamp(n.value) then o.value
                  else n.value end as v
        from jsonb_each(new.value::jsonb) n
        full join jsonb_each(old.value::jsonb) o on o.key = n.key) x), '{}'::jsonb);
  end if;
  new.value := coalesce((select jsonb_object_agg(e.key, e.value)
    from jsonb_each(new.value::jsonb) e where not exists (
      select 1 from public.rating_deletions d where d.user_id = new.user_id
      and d.kind = v_kind and d.item_id = e.key
      and public.rating_item_stamp(e.value) <= d.deleted_ms)), '{}'::jsonb);
  return new;
end $$;


ALTER FUNCTION "public"."guard_rating_state"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."handle_new_user"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  insert into public.profiles (id, username)
  values (new.id, 'user_' || substr(new.id::text, 1, 8))
  on conflict (id) do nothing;
  return new;
end;
$$;


ALTER FUNCTION "public"."handle_new_user"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."hold_level_floor"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  -- A client can never write its own floor (or anything else here).
  if current_user = 'authenticated' then
    new.level_floor := case when tg_op = 'UPDATE' then old.level_floor else 1 end;
  end if;
  new.level := greatest(coalesce(new.level, 1), coalesce(new.level_floor, 1));
  return new;
end $$;


ALTER FUNCTION "public"."hold_level_floor"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_abusive_text"("p" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
  select coalesce(
    regexp_replace(lower(translate(p, 'àáâãäåèéêëìíîïòóôõöùúûüýÿñç013457@$', 'aaaaaaeeeeiiiiooooouuuuyyncoieastas')), '[^a-z]+', ' ', 'g')
      ~ '\m(nigg(er|a|az|ers)|faggots?|fags?|retards?|kikes?|spics?|chinks?|cunts?|trann(y|ies)|kys)\M'
    or regexp_replace(lower(translate(p, 'àáâãäåèéêëìíîïòóôõöùúûüýÿñç013457@$', 'aaaaaaeeeeiiiiooooouuuuyyncoieastas')), '[^a-z]', '', 'g')
      ~ '(nigger|faggot|killyourself|hopeyoudie|^kys$)', false)
$_$;


ALTER FUNCTION "public"."is_abusive_text"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_admin"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select coalesce((select is_admin from public.profiles where id = auth.uid()), false)
$$;


ALTER FUNCTION "public"."is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."is_push_endpoint"("p_endpoint" "text") RETURNS boolean
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select coalesce(length(p_endpoint) <= 1000 and p_endpoint !~ '[[:space:]#]'
    and p_endpoint ~ '^https://(fcm\.googleapis\.com(:443)?/(fcm/send|wp)/[^/?#]+|updates\.push\.services\.mozilla\.com(:443)?/wpush/v[12]/[^/?#]+|web\.push\.apple\.com(:443)?/[^?#]+|wns[0-9]+-[a-z0-9-]+\.notify\.windows\.com(:443)?/)', false)
$$;


ALTER FUNCTION "public"."is_push_endpoint"("p_endpoint" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."level_for_xp"("p_xp" bigint) RETURNS integer
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
declare v_level integer := 1; v_acc bigint := 0;
begin
  loop
    exit when v_level >= 200;
    v_acc := v_acc + public.xp_step(v_level);
    exit when coalesce(p_xp, 0) < v_acc;
    v_level := v_level + 1;
  end loop;
  return v_level;
end $$;


ALTER FUNCTION "public"."level_for_xp"("p_xp" bigint) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."limit_comp_claims"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if new.key like 'comp:%' then
    -- Held to commit: a second claim by the same account waits, then counts this one.
    perform pg_advisory_xact_lock(hashtextextended('comp_claims:' || new.user_id::text, 0));
    if not exists (select 1 from public.milestone_claims where user_id = new.user_id and key = new.key)
       and (select count(*) from public.milestone_claims
             where user_id = new.user_id and key like 'comp:%'
               and created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') >= 2 then
      raise exception 'Two discography rewards a day — come back tomorrow for this one';
    end if;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."limit_comp_claims"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."listening_days_put"("p_rows" "jsonb") RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
declare
  v_uid uuid := auth.uid();
  v_n   integer;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' then raise exception 'rows must be a json array'; end if;
  if jsonb_array_length(p_rows) > 2000 then raise exception 'at most 2000 rows per call'; end if;
  if (select count(*) from public.listening_days where user_id = v_uid) >= 120000 then
    raise exception 'listening history limit reached' using errcode = 'P0429';
  end if;

  insert into public.listening_days as d
    (user_id, day, k, artist, track, album, track_uri, plays, ms, updated_at)
  select v_uid, x.day, x.k, x.artist, x.track, x.album, x.uri, x.plays, x.ms, now()
  from (
    select (r->>'day')::date                                   as day,
           left(r->>'k', 300)                                  as k,
           max(left(r->>'artist', 300))                        as artist,
           max(left(r->>'track', 300))                         as track,
           max(left(nullif(r->>'album', ''), 300))             as album,
           max(left(nullif(r->>'uri', ''), 100))               as uri,
           -- A day holds at most 86,400,000 ms; a track cannot honestly be
           -- played more than a few thousand times in one.
           least(max(greatest(coalesce((r->>'plays')::int, 0), 0)), 5000)         as plays,
           least(max(greatest(coalesce((r->>'ms')::bigint, 0), 0)), 86400000)     as ms
    from jsonb_array_elements(p_rows) r
    where coalesce(r->>'day', '') ~ '^\d{4}-\d{2}-\d{2}$' and (r->>'day')::date between date '2006-01-01' and current_date + 1
      and coalesce(r->>'k', '') <> ''
      and coalesce(r->>'artist', '') <> ''
      and coalesce(r->>'track', '') <> ''
    group by 1, 2
  ) x
  on conflict (user_id, day, k) do update set
    plays      = greatest(d.plays, excluded.plays),
    ms         = greatest(d.ms, excluded.ms),
    album      = coalesce(d.album, excluded.album),
    track_uri  = coalesce(d.track_uri, excluded.track_uri),
    updated_at = now();

  get diagnostics v_n = row_count;
  return v_n;
end;
$_$;


ALTER FUNCTION "public"."listening_days_put"("p_rows" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text" DEFAULT NULL::"text", "p_uri" "text" DEFAULT NULL::"text", "p_ms" integer DEFAULT 30000) RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
declare
  v_ms bigint := greatest(0, least(coalesce(p_ms, 0), 600000));
begin
  if auth.uid() is null then
    return;
  end if;
  if p_k is null or btrim(p_k) = '' or p_track is null or p_artist is null then
    return;
  end if;

  insert into public.listening_plays
    (user_id, k, track, artist, album, track_uri,
     plays, ms_played, first_played, last_played, source, updated_at)
  values
    (auth.uid(), p_k, p_track, p_artist, p_album, p_uri,
     1, v_ms, now(), now(), 'vinall', now())
  on conflict (user_id, k) do update set
    plays        = public.listening_plays.plays + 1,
    ms_played    = public.listening_plays.ms_played + v_ms,
    first_played = coalesce(public.listening_plays.first_played, now()),
    last_played  = now(),
    album        = coalesce(public.listening_plays.album, excluded.album),
    track_uri    = coalesce(public.listening_plays.track_uri, excluded.track_uri),
    updated_at   = now();
end;
$$;


ALTER FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text", "p_uri" "text", "p_ms" integer) OWNER TO "postgres";


COMMENT ON FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text", "p_uri" "text", "p_ms" integer) IS 'Adds exactly one play from VINALL''s own player. Takes no count. Never relabels an imported row''s source.';



CREATE OR REPLACE FUNCTION "public"."lock_rating_sync"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if auth.uid() is not null then
    perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 1));
  end if;
  return null;
end $$;


ALTER FUNCTION "public"."lock_rating_sync"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."mark_message_read"("p_message_id" "uuid") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  update public.messages
  set read_at = now()
  where id = p_message_id
    and recipient_id = auth.uid()
    and read_at is null;
end;
$$;


ALTER FUNCTION "public"."mark_message_read"("p_message_id" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."moment_likes_count"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    update public.moments set likes = likes + 1 where id = new.moment_id;
  elsif tg_op = 'DELETE' then
    update public.moments set likes = greatest(likes - 1, 0) where id = old.moment_id;
  end if;
  return null;
end $$;


ALTER FUNCTION "public"."moment_likes_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."moments_before_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  new.likes := 0;
  new.created_at := now();
  if auth.uid() is not null then
    new.user_id := auth.uid();
    if (select count(*) from public.moments
          where user_id = new.user_id and created_at > now() - interval '1 day') >= 20 then
      raise exception 'moment_daily_limit' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."moments_before_insert"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_conversations"() RETURNS TABLE("other_id" "uuid", "last_body" "text", "last_at" timestamp with time zone, "last_from_me" boolean, "unread_count" bigint)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
  with mine as (
    select
      case when sender_id = auth.uid() then recipient_id else sender_id end as other_id,
      sender_id, body, created_at, read_at
    from public.messages
    where sender_id = auth.uid() or recipient_id = auth.uid()
  ),
  ranked as (
    select *, row_number() over (partition by other_id order by created_at desc) as rn
    from mine
  )
  select
    r.other_id,
    r.body as last_body,
    r.created_at as last_at,
    (r.sender_id = auth.uid()) as last_from_me,
    (select count(*) from mine m2
       where m2.other_id = r.other_id and m2.sender_id <> auth.uid() and m2.read_at is null) as unread_count
  from ranked r
  where r.rn = 1
  order by r.created_at desc;
$$;


ALTER FUNCTION "public"."my_conversations"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."my_sealed_albums"() RETURNS TABLE("album_id" "text")
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select distinct r->>'album_id'
  from public.bid_wars w,
       lateral jsonb_array_elements(w.records) r
  where w.status = 'pending'
    and (w.initiator_id = auth.uid() or w.opponent_id = auth.uid());
$$;


ALTER FUNCTION "public"."my_sealed_albums"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."note_rating_delete"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_ms bigint;
begin
  if not exists (select 1 from auth.users where id = old.user_id) then return old; end if;
  if coalesce(current_setting('vinall.rating_delete_rpc', true), '') = '1' then return old; end if;
  v_ms := greatest(floor(extract(epoch from clock_timestamp()) * 1000)::bigint,
    public.rating_item_stamp(old.data::jsonb));
  insert into public.rating_deletions (user_id, kind, item_id, deleted_ms)
  values (old.user_id, old.kind, old.item_id, v_ms)
  on conflict (user_id, kind, item_id) do update
    set deleted_ms = greatest(rating_deletions.deleted_ms, excluded.deleted_ms);
  -- Re-run the state guard, removing the deleted key from the canonical blob.
  update public.app_state set value = value where user_id = old.user_id
    and key = case old.kind when 'album' then 'crate_albums_v1' else 'crate_songs_v1' end;
  return old;
end $$;


ALTER FUNCTION "public"."note_rating_delete"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notification_guard_facts"("p_actor" "uuid", "p_groove" "text") RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'username', (select username from public.profiles where id = p_actor),
    'avatar_url', (select avatar_url from public.profiles where id = p_actor),
    'groove_name', (select name from public.grooves where id::text = p_groove),
    'sent_last_hour', (select count(*) from public.notifications where actor_id = p_actor and created_at > now() - interval '1 hour'))
  where p_actor = auth.uid()
$$;


ALTER FUNCTION "public"."notification_guard_facts"("p_actor" "uuid", "p_groove" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."notify_admins_of_report"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  insert into public.notifications (user_id, actor_id, type, data)
  select p.id, null, 'report_new',
         jsonb_build_object('kind', new.target_kind, 'reason', left(coalesce(new.reason, ''), 80))
    from public.profiles p
   where p.is_admin and p.id is distinct from new.reporter_id;
  return new;
exception when others then
  return new;   -- an alert must never stop a report being filed
end $$;


ALTER FUNCTION "public"."notify_admins_of_report"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_daily_missions"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    AS $$
begin
  if current_user = 'authenticated' then
    new.missions_date    := old.missions_date;
    new.missions_claimed := old.missions_claimed;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."pin_daily_missions"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_groove_role"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if coalesce(current_setting('vinall.role_ok', true), '') = '1' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.role := 'member';
  else
    new.role := old.role;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."pin_groove_role"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_profile_cosmetics_on_insert"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  -- Equipping goes through saveProfile's UPSERT, and BEFORE INSERT triggers
  -- fire for an upsert even when the row exists (its NEW becomes EXCLUDED).
  -- An existing row is left to pin_profile_economy's UPDATE ownership checks.
  if exists (select 1 from public.profiles where id = new.id) then return new; end if;
  new.active_theme  := 'classic';
  new.active_banner := null;
  new.active_tag    := null;
  new.active_flair  := null;
  new.active_frame  := null;
  return new;
end $$;


ALTER FUNCTION "public"."pin_profile_cosmetics_on_insert"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_profile_economy"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if current_user not in ('authenticated', 'anon') then
    if tg_op = 'UPDATE' then
      -- Unchanged: lifetime_xp is still every Disc ever earned, and the
      -- Statistics tile prints it under exactly that name.
      if coalesce(new.discs, 0) > coalesce(old.discs, 0) then
        new.lifetime_xp := coalesce(old.lifetime_xp, 0) + (coalesce(new.discs, 0) - coalesce(old.discs, 0));
      end if;

      -- A game paid out. wallet_award_game merges a per-game count into
      -- game_awards for the day, so the day's total rising by one is a game
      -- completed — and it is already capped, which is what bounds this.
      if public.xp_awards_total(new.game_awards) > public.xp_awards_total(old.game_awards)
         or (new.game_awards_date is distinct from old.game_awards_date
             and public.xp_awards_total(new.game_awards) > 0) then
        new.games_completed := coalesce(old.games_completed, 0) + 1;
      end if;

      -- wallet_daily_login stamps this exactly once a day.
      if new.login_last_date is distinct from old.login_last_date
         and new.login_last_date is not null then
        new.active_days := coalesce(old.active_days, 0) + 1;
      end if;

      -- Recomputed here and not by the caller, so every definer path that
      -- touches a profile keeps the level honest without having to remember.
      new.xp_bonus :=
          1200 * coalesce((select count(*) from public.ratings r
                            where r.user_id = new.id and r.kind = 'album'), 0)
        +  300 * coalesce((select count(*) from public.ratings r
                            where r.user_id = new.id and r.kind = 'song'), 0)
        +  400 * coalesce(new.games_completed, 0)
        + 2000 * coalesce(new.active_days, 0);
      new.level := public.level_for_xp(coalesce(new.lifetime_xp, 0) + coalesce(new.xp_bonus, 0));
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_admin            := false;
    new.discs               := 0;
    new.streak_current      := 0;
    new.streak_best         := 0;
    new.streak_last_date    := null;
    new.streak_freezes      := 1;
    new.owned_themes        := '{classic}'::text[];
    new.owned_banners       := '{}'::text[];
    new.owned_tags          := '{}'::text[];
    new.owned_flairs        := '{}'::text[];
    new.owned_frames        := '{}'::text[];
    new.rating_awards_count := 0;
    new.lore_awards_count   := 0;
    new.game_awards_date    := null;
    new.game_awards         := '{}'::jsonb;
    new.game_plays_date     := null;
    new.game_plays          := '{}'::jsonb;
    new.spin_free_date      := null;
    new.login_streak        := 0;
    new.login_best          := 0;
    new.login_last_date     := null;
    new.banner_picks        := 0;
    new.album_picks         := 0;
    new.lifetime_xp         := 0;
    new.xp_bonus            := 0;
    new.games_completed     := 0;
    new.active_days         := 0;
    new.level               := 1;
    return new;
  end if;

  new.is_admin            := old.is_admin;
  new.discs               := old.discs;
  new.streak_current      := old.streak_current;
  new.streak_best         := old.streak_best;
  new.streak_last_date    := old.streak_last_date;
  new.streak_freezes      := old.streak_freezes;
  new.owned_themes        := old.owned_themes;
  new.owned_banners       := old.owned_banners;
  new.owned_tags          := old.owned_tags;
  new.owned_flairs        := old.owned_flairs;
  new.owned_frames        := old.owned_frames;
  new.rating_awards_date  := old.rating_awards_date;
  new.rating_awards_count := old.rating_awards_count;
  new.lore_awards_date    := old.lore_awards_date;
  new.lore_awards_count   := old.lore_awards_count;
  new.game_awards_date    := old.game_awards_date;
  new.game_awards         := old.game_awards;
  new.game_plays_date     := old.game_plays_date;
  new.game_plays          := old.game_plays;
  new.spin_free_date      := old.spin_free_date;
  new.login_streak        := old.login_streak;
  new.login_best          := old.login_best;
  new.login_last_date     := old.login_last_date;
  new.banner_picks        := old.banner_picks;
  new.album_picks         := old.album_picks;
  new.lifetime_xp         := old.lifetime_xp;
  -- WITHOUT THESE THREE LINES a client writes itself 10,000 active days,
  -- which is 20,000,000 XP and level 200 on a fresh account.
  new.xp_bonus            := old.xp_bonus;
  new.games_completed     := old.games_completed;
  new.active_days         := old.active_days;
  new.level               := old.level;

  if new.active_theme is not null
     and new.active_theme <> 'classic'
     and not (new.active_theme = any(coalesce(new.owned_themes, '{}'::text[]))) then
    new.active_theme := old.active_theme;
  end if;
  if new.active_banner is not null
     and not (new.active_banner = any(coalesce(new.owned_banners, '{}'::text[]))) then
    new.active_banner := old.active_banner;
  end if;
  if new.active_tag is not null
     and not (new.active_tag = any(coalesce(new.owned_tags, '{}'::text[]))) then
    new.active_tag := old.active_tag;
  end if;
  if new.active_flair is not null
     and not (new.active_flair = any(coalesce(new.owned_flairs, '{}'::text[]))) then
    new.active_flair := old.active_flair;
  end if;
  if new.active_frame is not null
     and not (new.active_frame = any(coalesce(new.owned_frames, '{}'::text[]))) then
    new.active_frame := old.active_frame;
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."pin_profile_economy"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_profile_is_admin"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  -- only constrain end users authenticated through the API
  if auth.role() is distinct from 'authenticated' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.is_admin := false;          -- no OLD row to inherit from
  else
    new.is_admin := old.is_admin;   -- ignore whatever the client sent
  end if;

  return new;
end;
$$;


ALTER FUNCTION "public"."pin_profile_is_admin"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_profile_social"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if tg_op = 'INSERT' then
    new.badges := '["og"]'::jsonb;
    new.referral_code := null;
    new.referred_by := null;
    new.referral_paid_count := 0;
  else
    new.badges := old.badges;
    new.referral_code := old.referral_code;
    new.referred_by := old.referred_by;
    new.referral_paid_count := old.referral_paid_count;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."pin_profile_social"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."pin_replay_unlocked"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  -- current_user, never the JWT: see "The pin trigger's escape hatch".
  if current_user = 'authenticated' then
    if tg_op = 'INSERT' then new.replay_unlocked := false;
    else new.replay_unlocked := old.replay_unlocked; end if;
  end if;
  return new;
end $$;


ALTER FUNCTION "public"."pin_replay_unlocked"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."push_fanout"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'extensions'
    AS $$
declare
  v_to uuid := (to_jsonb(new) ->> case when tg_table_name = 'messages' then 'recipient_id' else 'user_id' end)::uuid;
begin
  -- Nobody to tell: no HTTP call at all, which is nearly every row today.
  if v_to is null or not exists (select 1 from public.push_subscriptions where user_id = v_to) then return new; end if;
  begin
    perform net.http_post(
      url := 'https://vinall-lab.vercel.app/api/push',
      body := jsonb_build_object('table', tg_table_name, 'id', new.id::text),
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 5000
    );
  exception when others then
    null;  -- the row matters more than its push
  end;
  return new;
end $$;


ALTER FUNCTION "public"."push_fanout"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."push_subscribe"("p_endpoint" "text", "p_p256dh" "text", "p_auth" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if not public.is_push_endpoint(p_endpoint) then raise exception 'bad endpoint'; end if;
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$'
     or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'bad subscription keys'; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  if not exists (select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid())
     and (select count(*) from public.push_subscriptions where user_id = auth.uid()) >= 10 then
    raise exception 'too many subscriptions';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth)
  values (p_endpoint, auth.uid(), p_p256dh, p_auth)
  on conflict (endpoint) do update set user_id = excluded.user_id,
    p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end $_$;


ALTER FUNCTION "public"."push_subscribe"("p_endpoint" "text", "p_p256dh" "text", "p_auth" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."push_unsubscribe"("p_endpoint" "text") RETURNS "void"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
end $$;


ALTER FUNCTION "public"."push_unsubscribe"("p_endpoint" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rating_daily_cap"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if current_user <> 'authenticated' then return new; end if;
  if exists (select 1 from public.ratings r
              where r.user_id = new.user_id and r.kind = new.kind and r.item_id = new.item_id) then
    return new;   -- an update / re-rate, including an upsert of an existing row
  end if;
  if not public.rating_insert_allowed(new.user_id, new.kind) then return null; end if;
  return new;
end $$;


ALTER FUNCTION "public"."rating_daily_cap"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rating_delete"("p_kind" "text", "p_item_id" "text", "p_deleted_ms" bigint, "p_owner" "uuid") RETURNS bigint
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_me uuid := auth.uid(); v_ms bigint;
begin
  if v_me is null then raise exception 'not signed in'; end if;
  if p_owner is distinct from v_me then raise exception 'account changed'; end if;
  if p_kind is null or p_kind not in ('album', 'song') or p_item_id is null
     or length(p_item_id) not between 1 and 300 or p_deleted_ms is null
     or p_deleted_ms <= 0 or p_deleted_ms > 9007199254740991 then raise exception 'bad deletion'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_me::text, 1));
  insert into public.rating_deletions (user_id, kind, item_id, deleted_ms)
  values (v_me, p_kind, p_item_id, p_deleted_ms)
  on conflict (user_id, kind, item_id) do update
    set deleted_ms = greatest(rating_deletions.deleted_ms, excluded.deleted_ms)
  returning deleted_ms into v_ms;
  perform set_config('vinall.rating_delete_rpc', '1', true);
  delete from public.ratings where user_id = v_me and kind = p_kind and item_id = p_item_id
    and public.rating_item_stamp(data::jsonb) <= v_ms;
  perform set_config('vinall.rating_delete_rpc', '', true);
  if p_kind = 'album' then
    delete from public.crate_feed where user_id = v_me and album_id = p_item_id
      and created_at <= to_timestamp(v_ms / 1000.0);
  end if;
  update public.app_state set value = value where user_id = v_me
    and key = case p_kind when 'album' then 'crate_albums_v1' else 'crate_songs_v1' end;
  return v_ms;
end $$;


ALTER FUNCTION "public"."rating_delete"("p_kind" "text", "p_item_id" "text", "p_deleted_ms" bigint, "p_owner" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rating_insert_allowed"("p_user" "uuid", "p_kind" "text") RETURNS boolean
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_cap integer := case p_kind
    when 'song' then 400  when 'album' then 150
    when 'feed' then 600  when 'lore' then 300  when 'analytics' then 3000
    when 'comment' then 100 when 'follow' then 300 when 'liked' then 5000
    when 'plays' then 8000 when 'groove' then 20 when 'list' then 100 when 'lb' then 200
    else 0 end;
  v_n integer;
begin
  if p_user is null or p_user is distinct from auth.uid() or v_cap = 0 then return false; end if;
  insert into public.rating_daily_inserts as d (user_id, day, kind, n)
    values (p_user, v_today, p_kind, 1)
    on conflict (user_id, day, kind) do update set n = d.n + 1
    where d.n < v_cap
    returning n into v_n;
  if v_n is null then return false; end if;
  if v_n = 1 then delete from public.rating_daily_inserts where user_id = p_user and day < v_today; end if;
  return true;
end $$;


ALTER FUNCTION "public"."rating_insert_allowed"("p_user" "uuid", "p_kind" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."rating_item_stamp"("p_data" "jsonb") RETURNS bigint
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
  select greatest(
    case when p_data->>'ratedAt' ~ '^[0-9]{1,16}$' then (p_data->>'ratedAt')::bigint else 0 end,
    case when p_data->>'savedAt' ~ '^[0-9]{1,16}$' then (p_data->>'savedAt')::bigint else 0 end)
$_$;


ALTER FUNCTION "public"."rating_item_stamp"("p_data" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_norm"("p" "text") RETURNS "text"
    LANGUAGE "plpgsql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
declare s text;
begin
  s := coalesce(p, '');
  -- Strip diacritics: decompose, then drop the combining marks.
  s := regexp_replace(normalize(s, NFD), '[' || U&'\0300' || '-' || U&'\036F' || ']', '', 'g');
  -- Every shape of apostrophe, removed rather than spaced.
  s := translate(s, '''' || U&'\2019' || U&'\02BC' || '`', '');
  s := lower(s);
  s := regexp_replace(s, '\([^)]*\)', ' ', 'g');
  s := regexp_replace(s, '\[[^\]]*\]', ' ', 'g');
  -- \m is a word boundary, and it matters: without it this eats 'defeat ' too.
  s := regexp_replace(s, '\mfeat\.?\s.*$', ' ');
  s := replace(s, '&', ' and ');
  s := btrim(regexp_replace(s, '[^a-z0-9]+', ' ', 'g'));
  s := regexp_replace(s, '^the ', '');
  return s;
end $_$;


ALTER FUNCTION "public"."recall_norm"("p" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_points"("p_step" integer) RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    AS $$ select case coalesce(p_step, 9) when 0 then 1000 when 1 then 750 when 2 then 500 when 3 then 250 else 0 end $$;


ALTER FUNCTION "public"."recall_points"("p_step" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_points"("p_step" integer, "p_elapsed_ms" integer DEFAULT NULL::integer) RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select case
    when p_elapsed_ms is null then
      case coalesce(p_step, 9) when 0 then 1000 when 1 then 750 when 2 then 500 when 3 then 250 else 0 end
    else
      round((case coalesce(p_step, 9) when 0 then 1000 when 1 then 750 when 2 then 500 when 3 then 250 else 0 end)
            * (0.5 + 0.5 * (1 - least(greatest(p_elapsed_ms, 0), 30000) / 30000.0)))::integer
  end
$$;


ALTER FUNCTION "public"."recall_points"("p_step" integer, "p_elapsed_ms" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_session"("p_score" integer, "p_songs" integer, "p_streak" integer, "p_avg_reveal" integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me  uuid := auth.uid();
  -- Days since 2020-01-01 UTC: the clock the Drop, Cover Fire and the client
  -- half of this all count in.
  v_day integer := ((now() at time zone 'utc')::date - date '2020-01-01');
  v_best integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  -- A run is bounded by the pool: 118 songs at 1,000 plus the streak bonus is
  -- nowhere near this, and a number above it is arithmetic that did not happen.
  p_score  := greatest(least(coalesce(p_score, 0), 250000), 0);
  p_songs  := greatest(least(coalesce(p_songs, 0), 500), 0);
  p_streak := greatest(least(coalesce(p_streak, 0), 500), 0);

  insert into public.recall_results
    (user_id, mode, day, score, correct, songs, best_streak, reveal_seconds, verified)
  values (v_me, 'endless', v_day, p_score, p_songs > 0, p_songs, p_streak,
          greatest(least(coalesce(p_avg_reveal, 0), 10), 0), false);

  select max(score) into v_best from public.recall_results
    where user_id = v_me and mode = 'endless';
  return jsonb_build_object('best', coalesce(v_best, 0));
end $$;


ALTER FUNCTION "public"."recall_session"("p_score" integer, "p_songs" integer, "p_streak" integer, "p_avg_reveal" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_state"() RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  v_today integer := ((now() at time zone 'utc')::date - date '2020-01-01');
  v_row   public.recall_results;
  v_best  integer;
  v_days  integer;
  v_strk  integer;
begin
  if v_me is null then return jsonb_build_object('signed_in', false); end if;

  select * into v_row from public.recall_results
    where user_id = v_me and mode = 'daily' and day = v_today;
  select max(score) into v_best from public.recall_results where user_id = v_me and mode = 'endless';
  select count(*) into v_days from public.recall_results where user_id = v_me and mode = 'daily' and correct;

  -- Consecutive correct dailies ending today or yesterday. Grouped by
  -- (day - row_number), which is constant across a run of consecutive days.
  select coalesce(max(len), 0) into v_strk from (
    select count(*) as len, max(day) as last_day
    from (
      select day, day - (row_number() over (order by day))::integer as grp
      from (select distinct day from public.recall_results
              where user_id = v_me and mode = 'daily' and correct) d
    ) g group by grp
  ) s where s.last_day >= v_today - 1;

  return jsonb_build_object(
    'signed_in', true, 'day', v_today,
    'today', case when v_row.id is null then null else jsonb_build_object(
      'score', v_row.score, 'correct', v_row.correct, 'step', v_row.step,
      'reveal_seconds', v_row.reveal_seconds, 'verified', v_row.verified) end,
    'best_endless', coalesce(v_best, 0), 'days', coalesce(v_days, 0), 'streak', coalesce(v_strk, 0));
end $$;


ALTER FUNCTION "public"."recall_state"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me      uuid := auth.uid();
  v_answer  text;
  v_claim   text := nullif(public.recall_norm(coalesce(p_claim, '')), '');
  v_guess   text := public.recall_norm(coalesce(p_guess, ''));
  v_known   boolean;
  v_drift   boolean := false;
  v_correct boolean;
  v_score   integer;
  v_row     public.recall_results;
  v_mode    text := coalesce(nullif(p_mode, ''), 'daily');
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  p_step := greatest(least(coalesce(p_step, 3), 3), 0);
  p_attempts := greatest(least(coalesce(p_attempts, 1), 8), 1);

  select answer into v_answer from public.recall_daily where day = p_day;
  v_known := v_answer is not null;

  /* The schedule can go stale — a regenerated pool, or a day past the end of
     the rows below. Judging against a song the player did not hear would tell
     somebody they are wrong about a record they just named correctly, which is
     a far worse failure than an unverified row. So a disagreement falls back to
     what was actually played and says so; the client reports the drift. */
  if v_known and v_claim is not null and v_claim <> v_answer then
    v_drift := true; v_answer := v_claim; v_known := false;
  end if;

  if v_known then
    v_correct := (v_guess = v_answer);
  elsif v_claim is not null then
    v_correct := (v_guess = v_claim);          -- still the server's comparison
  else
    v_correct := coalesce(p_correct, false);   -- nothing to compare; trusted, and marked
  end if;

  v_score := case when v_correct then public.recall_points(p_step) else 0 end;

  if v_mode = 'daily' then
    select * into v_row from public.recall_results
      where user_id = v_me and day = p_day and mode = 'daily';
    if v_row.id is not null then
      return jsonb_build_object('already', true, 'correct', v_row.correct,
        'score', v_row.score, 'step', v_row.step, 'verified', v_row.verified);
    end if;
  end if;

  begin
    insert into public.recall_results
      (user_id, mode, day, track, step, reveal_seconds, attempts, score, correct, verified)
    values
      (v_me, v_mode, p_day, left(coalesce(p_claim, ''), 200), p_step,
       case p_step when 0 then 1 when 1 then 3 when 2 then 5 else 10 end,
       p_attempts, v_score, v_correct, v_known)
    returning * into v_row;
  exception when unique_violation then
    -- The select above is not atomic with this insert, and two phones can
    -- submit the same daily at once. The index is what actually enforces one
    -- go; this is how that enforcement is reported rather than thrown.
    select * into v_row from public.recall_results
      where user_id = v_me and day = p_day and mode = 'daily';
    return jsonb_build_object('already', true, 'correct', v_row.correct,
      'score', v_row.score, 'step', v_row.step, 'verified', v_row.verified);
  end;

  return jsonb_build_object('already', false, 'correct', v_correct, 'score', v_score,
                            'step', p_step, 'verified', v_known, 'drift', v_drift);
end $$;


ALTER FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean, "p_elapsed_ms" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me      uuid := auth.uid();
  v_answer  text;
  v_claim   text := nullif(public.recall_norm(coalesce(p_claim, '')), '');
  v_guess   text := public.recall_norm(coalesce(p_guess, ''));
  v_known   boolean;
  v_drift   boolean := false;
  v_correct boolean;
  v_score   integer;
  v_row     public.recall_results;
  v_mode    text := coalesce(nullif(p_mode, ''), 'daily');
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  p_step := greatest(least(coalesce(p_step, 3), 3), 0);
  p_attempts := greatest(least(coalesce(p_attempts, 1), 8), 1);

  select answer into v_answer from public.recall_daily where day = p_day;
  v_known := v_answer is not null;

  if v_known and v_claim is not null and v_claim <> v_answer then
    v_drift := true; v_answer := v_claim; v_known := false;
  end if;

  if v_known then
    v_correct := (v_guess = v_answer);
  elsif v_claim is not null then
    v_correct := (v_guess = v_claim);
  else
    v_correct := coalesce(p_correct, false);
  end if;


  v_score := case when v_correct then public.recall_points(p_step, p_elapsed_ms) else 0 end;

  if v_mode = 'daily' then
    select * into v_row from public.recall_results
      where user_id = v_me and day = p_day and mode = 'daily';
    if v_row.id is not null then
      return jsonb_build_object('already', true, 'correct', v_row.correct,
        'score', v_row.score, 'step', v_row.step, 'verified', v_row.verified);
    end if;
  end if;

  begin
    insert into public.recall_results
      (user_id, mode, day, track, step, reveal_seconds, attempts, score, correct, verified)
    values
      (v_me, v_mode, p_day, left(coalesce(p_claim, ''), 200), p_step,
       case p_step when 0 then 1 when 1 then 3 when 2 then 5 else 10 end,
       p_attempts, v_score, v_correct, v_known)
    returning * into v_row;
  exception when unique_violation then
    select * into v_row from public.recall_results
      where user_id = v_me and day = p_day and mode = 'daily';
    return jsonb_build_object('already', true, 'correct', v_row.correct,
      'score', v_row.score, 'step', v_row.step, 'verified', v_row.verified);
  end;

  return jsonb_build_object('already', false, 'correct', v_correct, 'score', v_score,
                            'step', p_step, 'verified', v_known, 'drift', v_drift);
end $$;


ALTER FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean, "p_elapsed_ms" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_tutorial_answer"() RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    AS $$ select 'memories'::text $$;


ALTER FUNCTION "public"."recall_tutorial_answer"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_tutorial_board"("p_friends" boolean DEFAULT false, "p_limit" integer DEFAULT 50) RETURNS "jsonb"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  v_fr   boolean := coalesce(p_friends, false) and v_me is not null;
  v_rows jsonb;
  v_mine public.recall_tutorial;
  v_myrk integer;
  v_tot  integer;
begin
  if coalesce(p_friends, false) and v_me is null then
    return jsonb_build_object('rows', '[]'::jsonb, 'total', 0, 'me', null);
  end if;
  p_limit := least(greatest(coalesce(p_limit, 50), 1), 100);
  select coalesce(jsonb_agg(x order by x.rk), '[]'::jsonb) into v_rows from (
    select t.user_id, t.score, t.elapsed_ms, t.correct, t.step,
           case t.step when 0 then 1 when 1 then 3 when 2 then 5 else 10 end as heard,
           t.created_at as achieved_at, p.username, p.avatar_url,
           row_number() over (order by t.score desc, t.elapsed_ms asc, t.created_at asc) as rk
    from public.recall_tutorial t
    left join public.profiles p on p.id = t.user_id
    where (not v_fr or t.user_id = v_me
           or t.user_id in (select f.following_id from public.follows f where f.follower_id = v_me))
    order by t.score desc, t.elapsed_ms asc, t.created_at asc
    limit p_limit) x;

  select count(*) into v_tot from public.recall_tutorial t
    where (not v_fr or t.user_id = v_me
           or t.user_id in (select f.following_id from public.follows f where f.follower_id = v_me));

  if v_me is not null then select * into v_mine from public.recall_tutorial where user_id = v_me; end if;
  if v_mine.user_id is not null then
    select 1 + count(*) into v_myrk from public.recall_tutorial t
      where (t.score > v_mine.score or (t.score = v_mine.score and t.elapsed_ms < v_mine.elapsed_ms)
             or (t.score = v_mine.score and t.elapsed_ms = v_mine.elapsed_ms and t.created_at < v_mine.created_at))
        and (not v_fr or t.user_id = v_me
             or t.user_id in (select f.following_id from public.follows f where f.follower_id = v_me));
  end if;

  return jsonb_build_object('rows', v_rows, 'total', v_tot,
    'me', case when v_mine.user_id is null then null else jsonb_build_object(
      'rank', v_myrk, 'score', v_mine.score, 'elapsed_ms', v_mine.elapsed_ms,
      'correct', v_mine.correct, 'step', v_mine.step) end);
end $$;


ALTER FUNCTION "public"."recall_tutorial_board"("p_friends" boolean, "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_tutorial_start"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me  uuid := auth.uid();
  v_row public.recall_tutorial;
  v_run public.recall_tutorial_runs;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;
  select * into v_row from public.recall_tutorial where user_id = v_me;
  if v_row.user_id is not null then
    return jsonb_build_object('already', true, 'score', v_row.score, 'correct', v_row.correct);
  end if;
  insert into public.recall_tutorial_runs (user_id) values (v_me)
    on conflict (user_id) do nothing;
  select * into v_run from public.recall_tutorial_runs where user_id = v_me;
  return jsonb_build_object('started_at', v_run.started_at, 'now', now());
end $$;


ALTER FUNCTION "public"."recall_tutorial_start"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recall_tutorial_submit"("p_guess" "text", "p_step" integer, "p_attempts" integer, "p_elapsed_ms" integer DEFAULT NULL::integer) RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me      uuid := auth.uid();
  v_run     public.recall_tutorial_runs;
  v_row     public.recall_tutorial;
  v_srv     integer;
  v_ms      integer;
  v_correct boolean;
  v_score   integer;
  v_ok      boolean := true;
  v_note    text;
  v_rank    jsonb;
begin
  if v_me is null then return jsonb_build_object('error', 'not_signed_in'); end if;

  select * into v_row from public.recall_tutorial where user_id = v_me;
  if v_row.user_id is not null then
    v_rank := public._recall_tutorial_rank(v_row.score, v_row.elapsed_ms, v_row.created_at);
    return jsonb_build_object('already', true, 'score', v_row.score, 'correct', v_row.correct,
      'step', v_row.step, 'elapsed_ms', v_row.elapsed_ms,
      'rank', v_rank->'rank', 'total', v_rank->'total');
  end if;

  -- No start, no score: a submission the server never saw begin cannot be timed.
  select * into v_run from public.recall_tutorial_runs where user_id = v_me;
  if v_run.user_id is null then return jsonb_build_object('error', 'not_started'); end if;

  p_step     := greatest(least(coalesce(p_step, 3), 3), 0);
  p_attempts := greatest(least(coalesce(p_attempts, 1), 8), 1);
  v_srv      := least(extract(epoch from (now() - v_run.started_at)) * 1000, 2000000000)::integer;
  v_ms       := greatest(coalesce(p_elapsed_ms, 0), v_srv - 400, 0);
  v_correct  := public.recall_norm(coalesce(p_guess, '')) = public.recall_tutorial_answer();

  -- Nobody names a song before its first second has played. A correct answer
  -- the server saw arrive inside that is filed, as a miss, and flagged.
  if v_correct and v_srv < 1000 then
    v_correct := false; v_ok := false; v_note := 'too fast';
  end if;

  v_score := case when v_correct then public.recall_points(p_step, v_ms) else 0 end;

  insert into public.recall_tutorial
    (user_id, score, correct, step, attempts, elapsed_ms, server_ms, verified, note)
  values (v_me, v_score, v_correct, p_step, p_attempts, v_ms, v_srv, v_ok, v_note)
  on conflict (user_id) do nothing
  returning * into v_row;
  if v_row.user_id is null then
    -- A second tab got there first; the first is the one that counts.
    select * into v_row from public.recall_tutorial where user_id = v_me;
  end if;

  v_rank := public._recall_tutorial_rank(v_row.score, v_row.elapsed_ms, v_row.created_at);
  return jsonb_build_object('already', false, 'score', v_row.score, 'correct', v_row.correct,
    'step', v_row.step, 'elapsed_ms', v_row.elapsed_ms, 'verified', v_row.verified,
    'rank', v_rank->'rank', 'total', v_rank->'total');
end $$;


ALTER FUNCTION "public"."recall_tutorial_submit"("p_guess" "text", "p_step" integer, "p_attempts" integer, "p_elapsed_ms" integer) OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."client_errors" (
    "id" bigint NOT NULL,
    "user_id" "uuid",
    "message" "text" NOT NULL,
    "source" "text",
    "line" integer,
    "col" integer,
    "stack" "text",
    "url" "text",
    "agent" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."client_errors" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."recent_errors"("p_limit" integer DEFAULT 30) RETURNS SETOF "public"."client_errors"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and is_admin) then
    raise exception 'Admins only';
  end if;
  return query
    select * from public.client_errors order by created_at desc limit greatest(p_limit, 1);
end;
$$;


ALTER FUNCTION "public"."recent_errors"("p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."referral_claim"("p_code" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me     uuid := auth.uid();
  v_spec   jsonb := public.referral_spec();
  v_ref    uuid;
  v_born   timestamptz;
  v_code   text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if v_code = '' then return jsonb_build_object('ok', false, 'reason', 'no_code'); end if;

  if exists (select 1 from public.referrals where referred_id = v_me) then
    return jsonb_build_object('ok', false, 'reason', 'already_claimed');
  end if;

  select id into v_ref from public.profiles where referral_code = v_code;
  if v_ref is null then return jsonb_build_object('ok', false, 'reason', 'unknown_code'); end if;
  if v_ref = v_me then return jsonb_build_object('ok', false, 'reason', 'self'); end if;

  -- "Verified as new, not an existing account." There is no onboarding event
  -- in this app, so account age is the honest test.
  select created_at into v_born from auth.users where id = v_me;
  if v_born is null then raise exception 'No account'; end if;
  if v_born < now() - ((v_spec ->> 'new_days')::int * interval '1 day') then
    return jsonb_build_object('ok', false, 'reason', 'not_new');
  end if;

  insert into public.referrals (referred_id, referrer_id, code)
  values (v_me, v_ref, v_code)
  on conflict (referred_id) do nothing;

  update public.profiles set referred_by = v_ref where id = v_me;

  return jsonb_build_object('ok', true, 'reason', 'claimed');
end $$;


ALTER FUNCTION "public"."referral_claim"("p_code" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."referral_my_code"() RETURNS "text"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  v_code  text;
  v_try   text;
  v_i     integer := 0;
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select referral_code into v_code from public.profiles where id = v_me;
  if v_code is not null then return v_code; end if;

  loop
    v_i := v_i + 1;
    if v_i > 40 then raise exception 'Could not allocate a code'; end if;
    v_try := '';
    for _j in 1..8 loop
      v_try := v_try || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from public.profiles where referral_code = v_try);
  end loop;

  update public.profiles set referral_code = v_try where id = v_me;
  return v_try;
end $$;


ALTER FUNCTION "public"."referral_my_code"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."referral_settle"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me      uuid := auth.uid();
  v_spec    jsonb := public.referral_spec();
  v_award   bigint := (v_spec ->> 'award')::bigint;
  v_req     integer := (v_spec ->> 'req_albums')::int;
  v_max     integer := (v_spec ->> 'max_paid')::int;
  v_row     public.referrals;
  v_albums  integer;
  v_conf    timestamptz;
  v_paid    integer;
  v_discs   bigint;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into v_row from public.referrals
   where referred_id = v_me for update;
  if v_row.referred_id is null then
    return jsonb_build_object('ok', false, 'reason', 'nothing');
  end if;
  if v_row.paid_at is not null then
    return jsonb_build_object('ok', false, 'reason', 'already_paid');
  end if;

  select email_confirmed_at into v_conf from auth.users where id = v_me;
  if v_conf is null then
    return jsonb_build_object('ok', false, 'reason', 'unconfirmed');
  end if;

  select count(*) into v_albums
    from public.ratings where user_id = v_me and kind = 'album';
  if v_albums < v_req then
    return jsonb_build_object('ok', false, 'reason', 'not_yet',
                              'have', v_albums, 'need', v_req);
  end if;

  -- The referrer's lifetime cap. The referred side is still paid when the
  -- referrer is capped out: they did the work, and the cap is about the person
  -- doing the inviting.
  select coalesce(referral_paid_count, 0) into v_paid
    from public.profiles where id = v_row.referrer_id for update;

  -- The referrer is paid only while under the cap. The referred side is paid
  -- either way: they did the ten albums, and the cap is a rule about how many
  -- times one person may be paid for inviting, not a reason to punish the
  -- person who turned up.
  if coalesce(v_paid, 0) < v_max then
    update public.profiles
       set discs = coalesce(discs, 0) + v_award,
           referral_paid_count = coalesce(referral_paid_count, 0) + 1
     where id = v_row.referrer_id;
  end if;

  update public.profiles set discs = coalesce(discs, 0) + v_award
   where id = v_me returning discs into v_discs;

  update public.referrals
     set paid_at = now(),
         referrer_award = case when coalesce(v_paid, 0) < v_max then v_award else 0 end,
         referred_award = v_award
   where referred_id = v_me;

  return jsonb_build_object(
    'ok', true, 'reason', 'paid',
    'award', v_award,
    'referrer_paid', (coalesce(v_paid, 0) < v_max),
    'discs', v_discs);
end $$;


ALTER FUNCTION "public"."referral_settle"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."referral_spec"() RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    AS $$
  select jsonb_build_object(
    'award',       20000,   -- each side, once
    'req_albums',  10,      -- the referred account must have rated this many
    'max_paid',    5,       -- lifetime paid referrals per referrer
    'new_days',    14       -- how new an account must be to claim a code
  );
$$;


ALTER FUNCTION "public"."referral_spec"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."referral_state"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me     uuid := auth.uid();
  v_spec   jsonb := public.referral_spec();
  v_code   text;
  v_paid   integer;
  v_inv    integer;
  v_done   integer;
  v_mine   public.referrals;
  v_albums integer;
  v_conf   timestamptz;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select referral_code, coalesce(referral_paid_count, 0)
    into v_code, v_paid from public.profiles where id = v_me;

  select count(*), count(paid_at) into v_inv, v_done
    from public.referrals where referrer_id = v_me;

  select * into v_mine from public.referrals where referred_id = v_me;
  select count(*) into v_albums from public.ratings where user_id = v_me and kind = 'album';
  select email_confirmed_at into v_conf from auth.users where id = v_me;

  return jsonb_build_object(
    'spec',        v_spec,
    'code',        v_code,
    'invited',     coalesce(v_inv, 0),
    'paid',        coalesce(v_done, 0),
    'paid_count',  coalesce(v_paid, 0),
    'capped',      coalesce(v_paid, 0) >= (v_spec ->> 'max_paid')::int,
    'mine',        case when v_mine.referred_id is null then null else jsonb_build_object(
                     'claimed', true,
                     'settled', v_mine.paid_at is not null,
                     'confirmed', v_conf is not null,
                     'albums', coalesce(v_albums, 0),
                     'need',   (v_spec ->> 'req_albums')::int) end);
end $$;


ALTER FUNCTION "public"."referral_state"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."reject_abusive_text"() RETURNS "trigger"
    LANGUAGE "plpgsql"
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_col text;
begin
  foreach v_col in array tg_argv loop
    if public.is_abusive_text(to_jsonb(new) ->> v_col) then
      raise exception 'blocked_words' using hint = 'That wording is not allowed on VINALL.';
    end if;
  end loop;
  return new;
end $$;


ALTER FUNCTION "public"."reject_abusive_text"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replay_listening"("p_from" "date", "p_to" "date") RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  with mine as (
    select day, k, artist, track, album, track_uri, plays, ms
    from public.listening_days where user_id = auth.uid()
  ),
  p as (select * from mine where day >= p_from and day <= p_to),
  art as (
    select lower(artist) as ak, max(artist) as artist,
           sum(plays)::bigint as plays, sum(ms)::bigint as ms, count(distinct k) as tracks
    from p group by lower(artist)
  ),
  firsts as (select lower(artist) as ak, min(day) as first_day from mine group by lower(artist))
  select jsonb_build_object(
    'data_from', (select min(day) from mine),
    'data_to',   (select max(day) from mine),
    'plays',   coalesce((select sum(plays) from p), 0),
    'ms',      coalesce((select sum(ms) from p), 0),
    'days',    (select count(distinct day) from p),
    'tracks',  (select count(distinct k) from p),
    'artists', (select count(*) from art),
    'top_artists', coalesce((select jsonb_agg(x) from (
        select artist, plays, ms, tracks from art order by ms desc, plays desc, artist limit 10) x), '[]'::jsonb),
    'top_tracks', coalesce((select jsonb_agg(x) from (
        select max(track) as track, max(artist) as artist, max(album) as album, max(track_uri) as uri,
               sum(plays)::bigint as plays, sum(ms)::bigint as ms
        from p group by k order by sum(plays) desc, sum(ms) desc, max(track) limit 10) x), '[]'::jsonb),
    'by_day', coalesce((select jsonb_agg(x order by x.d) from (
        select day as d, sum(ms)::bigint as ms, sum(plays)::bigint as plays from p group by day) x), '[]'::jsonb),
    'new_artists', coalesce((select jsonb_agg(x) from (
        select a.artist, a.plays, a.ms, f.first_day
        from art a join firsts f using (ak)
        where f.first_day >= p_from
        order by a.ms desc, a.artist limit 10) x), '[]'::jsonb),
    'new_artist_count', (select count(*) from art a join firsts f using (ak) where f.first_day >= p_from)
  );
$$;


ALTER FUNCTION "public"."replay_listening"("p_from" "date", "p_to" "date") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."replay_listening_index"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE
    SET "search_path" TO 'public'
    AS $$
  with mine as (select day, plays, ms from public.listening_days where user_id = auth.uid())
  select jsonb_build_object(
    'data_from', (select min(day) from mine),
    'data_to',   (select max(day) from mine),
    'weeks', coalesce((select jsonb_agg(x order by x.w) from (
        select date_trunc('week', day)::date as w, sum(plays)::bigint as plays, sum(ms)::bigint as ms
        from mine group by 1) x), '[]'::jsonb),
    'months', coalesce((select jsonb_agg(x order by x.m) from (
        select to_char(day, 'YYYY-MM') as m, sum(plays)::bigint as plays, sum(ms)::bigint as ms
        from mine group by 1) x), '[]'::jsonb)
  );
$$;


ALTER FUNCTION "public"."replay_listening_index"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."report_derive_target"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  -- Never the client's word. A target that cannot be found has no author.
  new.target_user_id := public.report_target_owner(new.target_kind, new.target_id);
  return new;
end $$;


ALTER FUNCTION "public"."report_derive_target"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."report_target_owner"("p_kind" "text", "p_target" "text") RETURNS "uuid"
    LANGUAGE "plpgsql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v uuid;
begin
  if p_target is null then return null; end if;
  if p_kind = 'feed' then select user_id into v from public.crate_feed where id::text = p_target;
  elsif p_kind = 'comment' and p_target like 'sc:%' then select user_id into v from public.song_comments where 'sc:' || id::text = p_target;
  elsif p_kind = 'comment' and p_target like 'fc:%' then select user_id into v from public.feed_comments where 'fc:' || id::text = p_target;
  elsif p_kind = 'moment' then select user_id into v from public.moments where id::text = p_target;
  elsif p_kind = 'list' then select user_id into v from public.lists where id::text = p_target;
  elsif p_kind = 'groove' then select owner_id into v from public.grooves where id::text = p_target;
  elsif p_kind = 'lore' then select user_id into v from public.lore_answers where id::text = p_target;
  elsif p_kind = 'user' then select id into v from public.profiles where id::text = p_target;
  end if;
  return v;
end $$;


ALTER FUNCTION "public"."report_target_owner"("p_kind" "text", "p_target" "text") OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."song_comments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "song_key" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text",
    "artist" "text",
    "body" "text" NOT NULL,
    "at_ms" integer,
    "likes" integer DEFAULT 0 NOT NULL,
    "hidden" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "song_comments_artist_check" CHECK (("char_length"("artist") <= 300)),
    CONSTRAINT "song_comments_at_ms_check" CHECK ((("at_ms" >= 0) AND ("at_ms" <= 30000))),
    CONSTRAINT "song_comments_body_check" CHECK ((("char_length"("body") >= 2) AND ("char_length"("body") <= 280))),
    CONSTRAINT "song_comments_song_key_check" CHECK ((("char_length"("song_key") >= 1) AND ("char_length"("song_key") <= 300))),
    CONSTRAINT "song_comments_title_check" CHECK (("char_length"("title") <= 300))
);


ALTER TABLE "public"."song_comments" OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."song_comment_add"("p_key" "text", "p_body" "text", "p_at_ms" integer DEFAULT NULL::integer, "p_title" "text" DEFAULT NULL::"text", "p_artist" "text" DEFAULT NULL::"text") RETURNS "public"."song_comments"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $_$
declare
  v_uid  uuid := auth.uid();
  v_body text;
  v_flat text;
  v_row  public.song_comments;
begin
  if v_uid is null then raise exception 'not_signed_in'; end if;
  if p_key is null or char_length(p_key) not between 1 and 300 then raise exception 'bad_key'; end if;

  v_body := regexp_replace(coalesce(p_body, ''), '[[:cntrl:]]', ' ', 'g');
  v_body := btrim(regexp_replace(v_body, '\s+', ' ', 'g'));
  if char_length(v_body) < 2 then raise exception 'too_short'; end if;
  if char_length(v_body) > 280 then raise exception 'too_long'; end if;

  -- Folded and squashed, so "k y s" and "F.A.G.G.O.T" are caught. Mirrors
  -- BAD_WORDS in index.html plus a few phrases of targeted abuse.
  v_flat := regexp_replace(lower(translate(v_body, 'àáâãäåèéêëìíîïòóôõöùúûüýÿñç013457@$', 'aaaaaaeeeeiiiiooooouuuuyyncoieastas')), '[^a-z]', '', 'g');
  if v_flat ~ '(nigger|nigga|faggot|retard|kike|spic|chink|cunt|tranny|killyourself|kys$|^kys|gokillyourself|hopeyoudie)' then
    raise exception 'blocked_words';
  end if;
  if v_body ~* '(https?://|www\.|[a-z0-9-]+\.(com|net|org|xyz|io|gg|ru|co|ly|me|app|link)(/|\s|$)|discord\.gg|t\.me/)' then
    raise exception 'no_links';
  end if;
  if v_body ~ '(.)\1{9,}' then raise exception 'spam'; end if;

  if (select count(*) from public.song_comments where user_id = v_uid and created_at > now() - interval '1 minute') >= 4 then
    raise exception 'slow_down';
  end if;
  if (select count(*) from public.song_comments where user_id = v_uid and created_at > now() - interval '1 day') >= 60 then
    raise exception 'daily_limit';
  end if;
  if exists (select 1 from public.song_comments where user_id = v_uid
             and lower(body) = lower(v_body) and created_at > now() - interval '1 day') then
    raise exception 'duplicate';
  end if;

  insert into public.song_comments (song_key, user_id, title, artist, body, at_ms)
  values (p_key, v_uid, left(p_title, 300), left(p_artist, 300), v_body,
          case when p_at_ms between 0 and 30000 then p_at_ms end)
  returning * into v_row;
  return v_row;
end $_$;


ALTER FUNCTION "public"."song_comment_add"("p_key" "text", "p_body" "text", "p_at_ms" integer, "p_title" "text", "p_artist" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."song_comment_autohide"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  begin
    if new.target_kind = 'comment' and new.target_id like 'sc:%' then
      if (select count(distinct reporter_id) from public.reports
          where target_kind = 'comment' and target_id = new.target_id) >= 3 then
        update public.song_comments set hidden = true
        where id::text = substr(new.target_id, 4);
      end if;
    end if;
  exception when others then null;
  end;
  return null;
end $$;


ALTER FUNCTION "public"."song_comment_autohide"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."song_comment_like_count"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public'
    AS $$
begin
  if tg_op = 'INSERT' then
    update public.song_comments set likes = likes + 1 where id = new.comment_id;
  else
    update public.song_comments set likes = greatest(0, likes - 1) where id = old.comment_id;
  end if;
  return null;
end $$;


ALTER FUNCTION "public"."song_comment_like_count"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."spin_free_available"() RETURNS boolean
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select coalesce(
    (select spin_free_date is distinct from (now() at time zone 'utc')::date
       from public.profiles where id = auth.uid()),
    false);
$$;


ALTER FUNCTION "public"."spin_free_available"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggestion_add"("p_kind" "text", "p_label" "text", "p_artist" "text" DEFAULT NULL::"text", "p_album" "text" DEFAULT NULL::"text", "p_album_id" "text" DEFAULT NULL::"text", "p_art" "text" DEFAULT NULL::"text", "p_note" "text" DEFAULT NULL::"text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me     uuid := auth.uid();
  v_key    text;
  v_label  text;
  v_n      integer;
  v_today  integer;
  v_limit  constant integer := 10;
  v_isnew  boolean;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  if p_kind not in ('song', 'tag') then raise exception 'Unknown suggestion kind %', p_kind; end if;

  v_label := btrim(coalesce(p_label, ''));
  if p_kind = 'tag' then v_label := left(v_label, 40); else v_label := left(v_label, 160); end if;
  v_key := public.suggestion_key(v_label);
  if v_key is null then raise exception 'That is empty once punctuation is taken off it'; end if;

  if p_kind = 'song' and coalesce(p_artist, '') <> '' then
    v_key := v_key || '|' || public.suggestion_key(p_artist);
  end if;

  -- Is this a NEW push, or a re-back of something already put forward? Only
  -- the first costs a slot, and the check has to happen before the insert.
  select not exists (
    select 1 from public.suggestions
     where kind = p_kind and user_id = v_me and key = v_key
  ) into v_isnew;

  if p_kind = 'song' and v_isnew then
    select count(*) into v_today
      from public.suggestions
     where kind = 'song' and user_id = v_me
       and created_at >= (now() at time zone 'utc')::date;
    if v_today >= v_limit then
      raise exception 'You have pushed % records today. More tomorrow.', v_limit;
    end if;
  end if;

  insert into public.suggestions (kind, user_id, key, label, artist, album, album_id, art, note)
  values (p_kind, v_me, v_key, v_label,
          nullif(btrim(coalesce(p_artist, '')), ''),
          nullif(btrim(coalesce(p_album, '')), ''),
          nullif(btrim(coalesce(p_album_id, '')), ''),
          nullif(btrim(coalesce(p_art, '')), ''),
          nullif(left(btrim(coalesce(p_note, '')), 140), ''))
  on conflict (kind, user_id, key) do update set
    label      = excluded.label,
    artist     = coalesce(excluded.artist, public.suggestions.artist),
    album      = coalesce(excluded.album, public.suggestions.album),
    album_id   = coalesce(excluded.album_id, public.suggestions.album_id),
    art        = coalesce(excluded.art, public.suggestions.art),
    note       = coalesce(excluded.note, public.suggestions.note);
    -- created_at deliberately NOT touched. See the header.

  select count(*) into v_n from public.suggestions where kind = p_kind and key = v_key;

  select count(*) into v_today
    from public.suggestions
   where kind = 'song' and user_id = v_me
     and created_at >= (now() at time zone 'utc')::date;

  return jsonb_build_object(
    'ok', true, 'key', v_key, 'label', v_label, 'backers', v_n,
    'pushed_today', v_today, 'push_limit', v_limit,
    'pushes_left', greatest(0, v_limit - v_today));
end $$;


ALTER FUNCTION "public"."suggestion_add"("p_kind" "text", "p_label" "text", "p_artist" "text", "p_album" "text", "p_album_id" "text", "p_art" "text", "p_note" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggestion_key"("p_text" "text") RETURNS "text"
    LANGUAGE "sql" IMMUTABLE
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select nullif(
    regexp_replace(
      lower(translate(coalesce(p_text, ''),
        'àáâãäåèéêëìíîïòóôõöùúûüçñýÿšžÀÁÂÃÄÅÈÉÊËÌÍÎÏÒÓÔÕÖÙÚÛÜÇÑÝŸŠŽ',
        'aaaaaaeeeeiiiiooooouuuucnyyszAAAAAAEEEEIIIIOOOOOUUUUCNYYSZ')),
      '[^a-z0-9]+', '', 'g'),
    '');
$$;


ALTER FUNCTION "public"."suggestion_key"("p_text" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggestion_list"("p_kind" "text", "p_q" "text" DEFAULT NULL::"text", "p_limit" integer DEFAULT 40) RETURNS TABLE("key" "text", "label" "text", "artist" "text", "album" "text", "album_id" "text", "art" "text", "note" "text", "backers" bigint, "last_at" timestamp with time zone, "mine" boolean)
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select
    s.key,
    -- The first spelling anybody used, so the chip reads like a tag rather
    -- than like the normalised key.
    (array_agg(s.label order by s.created_at))[1]              as label,
    (array_agg(s.artist order by s.created_at) filter (where s.artist is not null))[1]   as artist,
    (array_agg(s.album order by s.created_at) filter (where s.album is not null))[1]     as album,
    (array_agg(s.album_id order by s.created_at) filter (where s.album_id is not null))[1] as album_id,
    (array_agg(s.art order by s.created_at) filter (where s.art is not null))[1]         as art,
    (array_agg(s.note order by s.created_at desc) filter (where s.note is not null))[1]  as note,
    count(*)                                                    as backers,
    max(s.created_at)                                           as last_at,
    coalesce(bool_or(s.user_id = auth.uid()), false)            as mine
  from public.suggestions s
  where s.kind = p_kind
    and (p_q is null or public.suggestion_key(p_q) is null
         or s.key like public.suggestion_key(p_q) || '%')
  group by s.key
  -- Most-backed first, then most recent. A suggestion nobody else has made is
  -- still worth seeing, which is why this is not filtered on a minimum.
  order by count(*) desc, max(s.created_at) desc
  limit least(greatest(coalesce(p_limit, 40), 1), 100);
$$;


ALTER FUNCTION "public"."suggestion_list"("p_kind" "text", "p_q" "text", "p_limit" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggestion_quota"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'used', c.n,
    'limit', 10,
    'left', greatest(0, 10 - c.n))
  from (
    select count(*)::int as n
      from public.suggestions
     where kind = 'song' and user_id = auth.uid()
       and created_at >= (now() at time zone 'utc')::date
  ) c;
$$;


ALTER FUNCTION "public"."suggestion_quota"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."suggestion_remove"("p_kind" "text", "p_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare v_me uuid := auth.uid();
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  delete from public.suggestions where kind = p_kind and key = p_key and user_id = v_me;
  return jsonb_build_object('ok', true);
end $$;


ALTER FUNCTION "public"."suggestion_remove"("p_kind" "text", "p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unpost_deleted_album"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if old.kind <> 'album' then return old; end if;
  delete from public.crate_feed f
   where f.user_id = old.user_id
     and f.created_at <= clock_timestamp()
     and (f.album_id = old.item_id
          or (coalesce(old.data ->> 'name', '') <> '' and coalesce(old.data ->> 'artist', '') <> ''
              and lower(f.album_name) = lower(old.data ->> 'name')
              and lower(f.album_artist) = lower(old.data ->> 'artist')
              -- The same record still rated under another key keeps its post.
              and not exists (select 1 from public.ratings r
                               where r.user_id = old.user_id and r.kind = 'album' and r.item_id <> old.item_id
                                 and lower(r.data ->> 'name') = lower(old.data ->> 'name')
                                 and lower(r.data ->> 'artist') = lower(old.data ->> 'artist'))));
  return old;
end $$;


ALTER FUNCTION "public"."unpost_deleted_album"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."unpublish_private_feed"() RETURNS "trigger"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
begin
  if coalesce(new.ratings_visibility, 'public') <> 'public'
     and coalesce(old.ratings_visibility, 'public') = 'public' then
    delete from public.crate_feed where user_id = new.id;
  end if;
  if new.username is distinct from old.username or new.avatar_url is distinct from old.avatar_url then
    update public.crate_feed set username = new.username, avatar_url = coalesce(new.avatar_url, '')
     where user_id = new.id;
  end if;
  return null;
end $$;


ALTER FUNCTION "public"."unpublish_private_feed"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_activate_double"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me   uuid := auth.uid();
  p      public.profiles;
  v_cost constant integer := 10000;   -- mirrored as DOUBLE.cost in index.html
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;
  if p.boost_until is not null and p.boost_until > now() then
    raise exception 'A 2x boost is already running';
  end if;
  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'Not enough Discs';
  end if;
  update public.profiles set
    discs = case when coalesce(is_admin, false) then discs else coalesce(discs, 0) - v_cost end,
    boost_until = now() + interval '3 hours'
  where id = v_me
  returning * into p;
  return jsonb_build_object('ok', true, 'discs', p.discs, 'boost_until', p.boost_until, 'now', now());
end $$;


ALTER FUNCTION "public"."wallet_activate_double"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_award_game"("p_game" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_today date := (now() at time zone 'utc')::date;
  v_amt   integer;
  v_cap   integer;
  v_used  integer;
  v_earn  integer := 0;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  case p_game
    when 'earworm'     then v_amt := 2000; v_cap := 3;
    when 'drop'        then v_amt := 3000; v_cap := 1;
    when 'tournament'  then v_amt := 1600; v_cap := 2;
    when 'achievement' then v_amt := 1600; v_cap := 5;
    when 'higherlower' then v_amt := 1600; v_cap := 3;
    when 'blitz'       then v_amt := 1600; v_cap := 3;
    when 'recall'      then v_amt := 1600; v_cap := 3;
    else raise exception 'Unknown game: %', p_game;
  end case;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.game_awards_date is distinct from v_today then
    p.game_awards_date := v_today;
    p.game_awards := '{}'::jsonb;
  end if;

  v_used := coalesce((p.game_awards ->> p_game)::integer, 0);
  if v_used < v_cap then
    v_earn := v_amt;
    p.game_awards := p.game_awards || jsonb_build_object(p_game, v_used + 1);
  end if;

  update public.profiles set
    discs            = coalesce(discs, 0) + v_earn,
    game_awards_date = p.game_awards_date,
    game_awards      = p.game_awards
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'earned', v_earn,
    'capped', (v_earn = 0),
    'discs',  p.discs,
    'streak_current', p.streak_current,
    'streak_best', p.streak_best,
    'streak_freezes', p.streak_freezes,
    'owned_themes', p.owned_themes,
    'owned_banners', p.owned_banners,
    'lifetime_xp', p.lifetime_xp, 'level', p.level
  );
end;
$$;


ALTER FUNCTION "public"."wallet_award_game"("p_game" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_buy"("p_kind" "text", "p_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_cost  integer;
  v_owned text[];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select cost into v_cost from public.shop_items where kind = p_kind and key = p_key;
  if v_cost is null then raise exception 'No such item'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p_kind <> 'boost' then
    v_owned := case p_kind
      when 'theme'  then coalesce(p.owned_themes,  '{}'::text[])
      when 'banner' then coalesce(p.owned_banners, '{}'::text[])
      when 'tag'    then coalesce(p.owned_tags,    '{}'::text[])
      when 'flair'  then coalesce(p.owned_flairs,  '{}'::text[])
      when 'frame'  then coalesce(p.owned_frames,  '{}'::text[])
      else '{}'::text[] end;
    if p_key = any(v_owned) then raise exception 'Already owned'; end if;
  end if;

  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'Not enough Discs';
  end if;

  update public.profiles set
    discs = case when coalesce(is_admin, false) then discs else coalesce(discs, 0) - v_cost end,
    owned_themes  = case when p_kind = 'theme'  then array_append(coalesce(owned_themes,  '{}'::text[]), p_key) else owned_themes  end,
    owned_banners = case when p_kind = 'banner' then array_append(coalesce(owned_banners, '{}'::text[]), p_key) else owned_banners end,
    owned_tags    = case when p_kind = 'tag'    then array_append(coalesce(owned_tags,    '{}'::text[]), p_key) else owned_tags    end,
    owned_flairs  = case when p_kind = 'flair'  then array_append(coalesce(owned_flairs,  '{}'::text[]), p_key) else owned_flairs  end,
    owned_frames  = case when p_kind = 'frame'  then array_append(coalesce(owned_frames,  '{}'::text[]), p_key) else owned_frames  end,
    streak_freezes = case when p_kind = 'boost' and p_key = 'freeze'
                          then coalesce(streak_freezes, 0) + 1 else streak_freezes end
  where id = v_me
  returning * into p;

  return jsonb_build_object('ok', true, 'discs', p.discs,
                            'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners,
                            'owned_tags', p.owned_tags, 'owned_flairs', p.owned_flairs,
                            'owned_frames', p.owned_frames,
                            'streak_freezes', p.streak_freezes,
                            'album_picks', p.album_picks,
                            'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $$;


ALTER FUNCTION "public"."wallet_buy"("p_kind" "text", "p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_claim_milestone"("p_key" "text") RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $_$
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
                              'discs', p.discs, 'lifetime_xp', p.lifetime_xp,
                              'level', p.level);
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
                            'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $_$;


ALTER FUNCTION "public"."wallet_claim_milestone"("p_key" "text") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_daily_login"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_today  date := (now() at time zone 'utc')::date;
  v_gap    integer;
  v_earn   integer := 0;
  v_pick   boolean := false;
  v_first  boolean := false;
  v_pos    integer;
  v_cycle  integer;
  v_kind   text := 'discs';
  v_label  text;
  v_tag    text;
  v_roll   integer;
  v_picks  integer := 0;
  -- Disc days. Days 5 and 7 are not Discs in either week; 0 there.
  v_ladder integer[] := array[1500, 2000, 2500, 3000, 0, 25000, 0];
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.login_last_date = v_today then
    return jsonb_build_object(
      'earned', 0, 'claimed_already', true, 'album_pick', false,
      'login_streak', p.login_streak, 'login_best', p.login_best,
      'login_last_date', p.login_last_date, 'replay_unlocked', p.replay_unlocked,
      'album_picks', p.album_picks, 'discs', p.discs);
  end if;

  v_first := p.login_last_date is null;
  v_gap := case when p.login_last_date is null then null else v_today - p.login_last_date end;

  if v_gap = 1 then p.login_streak := p.login_streak + 1; else p.login_streak := 1; end if;
  p.login_best := greatest(coalesce(p.login_best, 0), p.login_streak);
  p.login_last_date := v_today;

  v_pos   := ((p.login_streak - 1) % 7) + 1;
  v_cycle := (p.login_streak - 1) / 7;          -- 0 = the first week of this run
  v_earn  := v_ladder[v_pos];

  if v_pos = 5 then
    if v_cycle = 0 then
      v_kind := 'wrapped'; v_label := 'VINALL Wrapped';
      p.replay_unlocked := true;
    elsif not ('profit' = any(coalesce(p.owned_tags, '{}'::text[]))) then
      v_kind := 'tag'; v_tag := 'profit'; v_label := 'I GOT TOO MUCH PROFIT';
      p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), 'profit');
    else
      v_kind := 'discs'; v_earn := 10000; v_label := '10,000 Discs';
    end if;
  elsif v_pos = 7 then
    if v_cycle = 0 then
      v_kind := 'grand'; v_label := 'Album of your choice + IT''S VIRJI ISN''T IT';
      v_picks := 1;
      if not ('virji' = any(coalesce(p.owned_tags, '{}'::text[]))) then
        p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), 'virji');
        v_tag := 'virji';
      end if;
    else
      -- The box. 1000 slots: 400 15k · 250 30k · 150 one record · 120 a tag
      -- you do not own · 60 60k · 20 three records. Expected Discs-equivalent
      -- is well under a week of play, and it lands once a week at most.
      v_kind := 'mystery';
      v_roll := floor(random() * 1000)::int;
      if v_roll < 400 then v_earn := 15000; v_label := '15,000 Discs';
      elsif v_roll < 650 then v_earn := 30000; v_label := '30,000 Discs';
      elsif v_roll < 800 then v_picks := 1; v_label := 'An album of your choice';
      elsif v_roll < 920 then
        select s.key, s.name into v_tag, v_label from public.shop_items s
        where s.kind = 'tag' and not (s.key = any(coalesce(p.owned_tags, '{}'::text[])))
        order by random() limit 1;
        if v_tag is null then v_earn := 30000; v_label := '30,000 Discs';
        else p.owned_tags := array_append(coalesce(p.owned_tags, '{}'::text[]), v_tag); end if;
      elsif v_roll < 980 then v_earn := 60000; v_label := '60,000 Discs';
      else v_picks := 3; v_label := 'Three albums of your choice';
      end if;
    end if;
  end if;

  if v_picks > 0 then
    v_pick := true;
    p.album_picks := coalesce(p.album_picks, 0) + v_picks;
  end if;

  update public.profiles set
    discs           = coalesce(discs, 0) + v_earn,
    login_streak    = p.login_streak,
    login_best      = p.login_best,
    login_last_date = p.login_last_date,
    album_picks     = p.album_picks,
    owned_tags      = p.owned_tags,
    replay_unlocked = p.replay_unlocked
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'earned', v_earn, 'claimed_already', false, 'album_pick', v_pick, 'picks', v_picks,
    'first_ever', v_first, 'day', v_pos, 'cycle', v_cycle,
    'granted', jsonb_build_object('kind', v_kind, 'label', v_label, 'tag', v_tag, 'picks', v_picks, 'discs', v_earn),
    'login_streak', p.login_streak, 'login_best', p.login_best,
    'login_last_date', p.login_last_date, 'replay_unlocked', p.replay_unlocked,
    'album_picks', p.album_picks, 'discs', p.discs,
    'owned_tags', p.owned_tags,
    'owned_banners', p.owned_banners, 'owned_themes', p.owned_themes,
    'streak_current', p.streak_current, 'streak_best', p.streak_best,
    'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $$;


ALTER FUNCTION "public"."wallet_daily_login"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_level"() RETURNS "jsonb"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select jsonb_build_object(
    'level', p.level,
    'xp', coalesce(p.lifetime_xp, 0) + coalesce(p.xp_bonus, 0),
    'discs_xp', p.lifetime_xp,
    'bonus_xp', p.xp_bonus,
    'albums', (select count(*) from public.ratings r where r.user_id = p.id and r.kind = 'album'),
    'songs',  (select count(*) from public.ratings r where r.user_id = p.id and r.kind = 'song'),
    'games',  p.games_completed,
    'days',   p.active_days,
    'weights', public.xp_weights(),
    'floor', public.xp_floor(p.level),
    'next', public.xp_floor(p.level + 1),
    'step', public.xp_step(p.level),
    'into', (coalesce(p.lifetime_xp, 0) + coalesce(p.xp_bonus, 0)) - public.xp_floor(p.level),
    'discs', p.discs)
  from public.profiles p where p.id = auth.uid();
$$;


ALTER FUNCTION "public"."wallet_level"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_record_rating"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me    uuid := auth.uid();
  p       public.profiles;
  v_today date := (now() at time zone 'utc')::date;
  v_gap   integer;
  v_earn  integer := 0;
  v_miles integer[] := array[7, 30, 100, 365];
  v_hit   integer := null;
begin
  if v_me is null then raise exception 'Not signed in'; end if;
  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.rating_awards_date is distinct from v_today then
    p.rating_awards_date := v_today;
    p.rating_awards_count := 0;
  end if;

  -- The 10 is the defence. The 400 is the lever.
  if p.rating_awards_count < 10 then
    v_earn := 400;
    p.rating_awards_count := p.rating_awards_count + 1;
  end if;

  if p.streak_last_date is distinct from v_today then
    v_gap := case when p.streak_last_date is null then null
                  else v_today - p.streak_last_date end;
    if v_gap is null then
      p.streak_current := 1;
    elsif v_gap = 1 then
      p.streak_current := p.streak_current + 1;
    elsif v_gap > 1 then
      -- One freeze covers ONE missed day. Missing more days than you hold
      -- freezes resets the streak and leaves the freezes where they are:
      -- spending them on a streak that breaks anyway would be a loss with
      -- nothing bought.
      if coalesce(p.streak_freezes, 0) >= v_gap - 1 then
        p.streak_freezes := p.streak_freezes - (v_gap - 1);
        p.streak_current := p.streak_current + 1;
        p.streak_freeze_used_on := v_today - 1;
      else
        p.streak_current := 1;
      end if;
    end if;
    p.streak_best := greatest(coalesce(p.streak_best, 0), p.streak_current);
    p.streak_last_date := v_today;
    if p.streak_current = any(v_miles) then v_hit := p.streak_current; end if;
  end if;

  update public.profiles set
    discs = coalesce(discs, 0) + v_earn,
    streak_current = p.streak_current, streak_best = p.streak_best,
    streak_last_date = p.streak_last_date, streak_freezes = p.streak_freezes,
    streak_freeze_used_on = p.streak_freeze_used_on,
    rating_awards_date = p.rating_awards_date, rating_awards_count = p.rating_awards_count
  where id = v_me
  returning * into p;

  return jsonb_build_object('earned', v_earn, 'milestone', v_hit,
                            'discs', p.discs, 'streak_current', p.streak_current,
                            'streak_best', p.streak_best, 'streak_freezes', p.streak_freezes,
                            'streak_freeze_used_on', p.streak_freeze_used_on,
                            'boost_until', p.boost_until);
end $$;


ALTER FUNCTION "public"."wallet_record_rating"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."wallet_spin"() RETURNS "jsonb"
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_me     uuid := auth.uid();
  p        public.profiles;
  v_cost   integer := 5000;
  v_today  date := (now() at time zone 'utc')::date;
  v_free   boolean := false;
  v_pay    integer;
  v_total  integer;
  v_roll   integer;
  v_acc    integer := 0;
  v_item   public.spin_items;
  v_gain   integer := 0;
  v_dupe   boolean := false;
  v_ref    text;
  v_shown  text;
  v_shop_cost integer;
begin
  if v_me is null then raise exception 'Not signed in'; end if;

  select * into p from public.profiles where id = v_me for update;
  if p.id is null then raise exception 'No profile'; end if;

  if p.spin_free_date is distinct from v_today then
    v_free  := true;
    v_cost  := 0;
    p.spin_free_date := v_today;
  end if;

  if not coalesce(p.is_admin, false) and coalesce(p.discs, 0) < v_cost then
    raise exception 'That costs % Discs', v_cost;
  end if;

  select sum(weight) into v_total from public.spin_items;
  if coalesce(v_total, 0) < 1 then raise exception 'Nothing to win'; end if;

  v_roll := floor(random() * v_total) + 1;
  for v_item in select * from public.spin_items order by key loop
    v_acc := v_acc + v_item.weight;
    exit when v_acc >= v_roll;
  end loop;

  if not coalesce(p.is_admin, false) then
    p.discs := p.discs - v_cost;
  end if;

  v_ref   := v_item.ref;
  v_shown := v_item.label;
  v_pay   := v_item.amount;

  if v_item.kind = 'discs' then
    p.discs := p.discs + v_pay;
    v_gain := v_pay;

  elsif v_item.kind = 'picks' then
    p.album_picks := coalesce(p.album_picks, 0) + v_item.amount;

  elsif v_item.kind = 'tag' then
    select key into v_ref
      from public.shop_items
     where kind = 'tag'
       and not (key = any(coalesce(p.owned_tags, '{}'::text[])))
     order by random() limit 1;

    if v_ref is null then
      -- Every tag already owned. No item to price a duplicate against, so
      -- the tier's flat amount is what is left to pay.
      v_dupe := true;
      v_ref  := null;
      p.discs := p.discs + v_pay;
      v_gain := v_pay;
    else
      select name into v_shown from public.shop_items where kind = 'tag' and key = v_ref;
      p.owned_tags := (select array(select distinct unnest(coalesce(p.owned_tags, '{}'::text[]) || v_ref)));
    end if;

  elsif v_item.kind in ('theme', 'banner', 'flair', 'frame') then
    if v_ref = any(coalesce(
         case v_item.kind
           when 'theme'  then p.owned_themes
           when 'banner' then p.owned_banners
           when 'flair'  then p.owned_flairs
           else p.owned_frames end, '{}'::text[])) then
      v_dupe := true;
      select cost into v_shop_cost from public.shop_items where kind = v_item.kind and key = v_ref;
      v_pay := greatest(1, round(coalesce(v_shop_cost, v_item.amount) * 0.5));
      p.discs := p.discs + v_pay;
      v_gain := v_pay;
    elsif v_item.kind = 'theme' then
      p.owned_themes := (select array(select distinct unnest(coalesce(p.owned_themes, '{}'::text[]) || v_ref)));
    elsif v_item.kind = 'banner' then
      p.owned_banners := (select array(select distinct unnest(coalesce(p.owned_banners, '{}'::text[]) || v_ref)));
    elsif v_item.kind = 'flair' then
      p.owned_flairs := (select array(select distinct unnest(coalesce(p.owned_flairs, '{}'::text[]) || v_ref)));
    else
      p.owned_frames := (select array(select distinct unnest(coalesce(p.owned_frames, '{}'::text[]) || v_ref)));
    end if;
  end if;

  update public.profiles set
    discs           = p.discs,
    spin_free_date  = p.spin_free_date,
    owned_themes  = p.owned_themes,
    owned_banners = p.owned_banners,
    owned_tags    = p.owned_tags,
    owned_flairs  = p.owned_flairs,
    owned_frames  = p.owned_frames,
    album_picks   = p.album_picks
  where id = v_me
  returning * into p;

  return jsonb_build_object(
    'cost', case when coalesce(p.is_admin, false) then 0 else v_cost end,
    'free', v_free,
    'key', v_item.key, 'kind', v_item.kind, 'label', v_item.label,
    'granted', v_shown, 'ref', v_ref, 'tier', v_item.tier,
    'gained', v_gain, 'duplicate', v_dupe,
    'picks', case when v_item.kind = 'picks' then v_item.amount else 0 end,
    'discs', p.discs, 'album_picks', p.album_picks,
    'owned_themes', p.owned_themes, 'owned_banners', p.owned_banners,
    'owned_tags', p.owned_tags, 'owned_flairs', p.owned_flairs,
    'owned_frames', p.owned_frames,
    'lifetime_xp', p.lifetime_xp, 'level', p.level);
end $$;


ALTER FUNCTION "public"."wallet_spin"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."profiles" (
    "id" "uuid" NOT NULL,
    "username" "text",
    "bio" "text" DEFAULT ''::"text",
    "avatar_url" "text" DEFAULT ''::"text",
    "top3" "jsonb" DEFAULT '[]'::"jsonb",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    "top_songs_all" "jsonb" DEFAULT '[]'::"jsonb",
    "top_songs_now" "jsonb" DEFAULT '[]'::"jsonb",
    "badges" "jsonb" DEFAULT '[]'::"jsonb",
    "fav_artist" "jsonb",
    "ratings_visibility" "text" DEFAULT 'public'::"text" NOT NULL,
    "discs" integer DEFAULT 0 NOT NULL,
    "streak_current" integer DEFAULT 0 NOT NULL,
    "streak_best" integer DEFAULT 0 NOT NULL,
    "streak_last_date" "date",
    "streak_freezes" integer DEFAULT 1 NOT NULL,
    "owned_themes" "text"[] DEFAULT '{classic}'::"text"[] NOT NULL,
    "active_theme" "text" DEFAULT 'classic'::"text" NOT NULL,
    "owned_banners" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "active_banner" "text",
    "is_admin" boolean DEFAULT false NOT NULL,
    "rating_awards_date" "date",
    "rating_awards_count" integer DEFAULT 0 NOT NULL,
    "lore_awards_date" "date",
    "lore_awards_count" integer DEFAULT 0 NOT NULL,
    "game_awards_date" "date",
    "game_awards" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "login_streak" integer DEFAULT 0 NOT NULL,
    "login_best" integer DEFAULT 0 NOT NULL,
    "login_last_date" "date",
    "banner_picks" integer DEFAULT 0 NOT NULL,
    "lifetime_xp" bigint DEFAULT 0 NOT NULL,
    "level" integer DEFAULT 1 NOT NULL,
    "owned_tags" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "active_tag" "text",
    "owned_flairs" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "active_flair" "text",
    "owned_frames" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "active_frame" "text",
    "album_picks" integer DEFAULT 0 NOT NULL,
    "game_plays_date" "date",
    "game_plays" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "spin_free_date" "date",
    "referral_code" "text",
    "referred_by" "uuid",
    "referral_paid_count" integer DEFAULT 0 NOT NULL,
    "xp_bonus" bigint DEFAULT 0 NOT NULL,
    "games_completed" integer DEFAULT 0 NOT NULL,
    "active_days" integer DEFAULT 0 NOT NULL,
    "likes_public" boolean DEFAULT false NOT NULL,
    "missions_date" "date",
    "missions_claimed" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "birth_year" integer,
    "boost_until" timestamp with time zone,
    "streak_freeze_used_on" "date",
    "hidden_lists" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "replay_unlocked" boolean DEFAULT false NOT NULL,
    "level_floor" integer DEFAULT 1 NOT NULL,
    CONSTRAINT "profiles_birth_year_unused" CHECK (("birth_year" IS NULL)),
    CONSTRAINT "profiles_hidden_lists_len" CHECK ((COALESCE("array_length"("hidden_lists", 1), 0) <= 200))
);


ALTER TABLE "public"."profiles" OWNER TO "postgres";


COMMENT ON COLUMN "public"."profiles"."level_floor" IS 'The level an account had when the curve changed (20261021110000). level never drops below it.';



CREATE OR REPLACE FUNCTION "public"."wallet_state"() RETURNS "public"."profiles"
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$ select * from public.profiles where id = auth.uid(); $$;


ALTER FUNCTION "public"."wallet_state"() OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."war_award"("p_user" "uuid", "p_amount" integer) RETURNS integer
    LANGUAGE "plpgsql" SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
declare
  v_today date := (now() at time zone 'utc')::date;
  v_cap   integer := 3;
  v_used  integer;
begin
  if p_user is null then return 0; end if;

  update public.profiles set
    discs = coalesce(discs, 0) + case
              when game_awards_date is distinct from v_today then p_amount
              when coalesce((game_awards ->> 'bidwar')::integer, 0) < v_cap then p_amount
              else 0 end,
    game_awards_date = v_today,
    -- A rolled date wipes yesterday's counters for every game, which is what
    -- wallet_award_game does too. A matching date merges, so the two functions
    -- do not clear each other.
    game_awards = case
              when game_awards_date is distinct from v_today
                then jsonb_build_object('bidwar', 1)
              else coalesce(game_awards, '{}'::jsonb) ||
                   jsonb_build_object('bidwar',
                     coalesce((game_awards ->> 'bidwar')::integer, 0) + 1) end
  where id = p_user
  returning coalesce((game_awards ->> 'bidwar')::integer, 0) into v_used;

  if v_used is null then return 0; end if;
  -- The counter is never clamped, so "the new count is within the cap" is
  -- exactly "this one was paid".
  return case when v_used <= v_cap then p_amount else 0 end;
end $$;


ALTER FUNCTION "public"."war_award"("p_user" "uuid", "p_amount" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."xp_awards_total"("p" "jsonb") RETURNS integer
    LANGUAGE "sql" IMMUTABLE
    AS $_$
  select case when jsonb_typeof(coalesce(p, '{}'::jsonb)) <> 'object' then 0
         else coalesce((select sum((value)::text::integer)
                          from jsonb_each_text(p) as t(key, value)
                         where value ~ '^[0-9]+$'), 0) end;
$_$;


ALTER FUNCTION "public"."xp_awards_total"("p" "jsonb") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."xp_bonus_for"("p_user" "uuid") RETURNS bigint
    LANGUAGE "sql" STABLE SECURITY DEFINER
    SET "search_path" TO 'public', 'pg_temp'
    AS $$
  select
      1200 * coalesce((select count(*) from public.ratings r
                        where r.user_id = p_user and r.kind = 'album'), 0)
    +  300 * coalesce((select count(*) from public.ratings r
                        where r.user_id = p_user and r.kind = 'song'), 0)
    +  400 * coalesce((select games_completed from public.profiles where id = p_user), 0)
    + 2000 * coalesce((select active_days     from public.profiles where id = p_user), 0);
$$;


ALTER FUNCTION "public"."xp_bonus_for"("p_user" "uuid") OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."xp_floor"("p_level" integer) RETURNS bigint
    LANGUAGE "plpgsql" IMMUTABLE
    AS $$
declare v_total bigint := 0; i integer;
begin
  for i in 1 .. greatest(p_level, 1) - 1 loop
    v_total := v_total + public.xp_step(i);
  end loop;
  return v_total;
end $$;


ALTER FUNCTION "public"."xp_floor"("p_level" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."xp_step"("p_level" integer) RETURNS bigint
    LANGUAGE "sql" IMMUTABLE
    AS $$ select greatest(1, round(1500 * power(greatest(p_level, 1), 1.6)))::bigint; $$;


ALTER FUNCTION "public"."xp_step"("p_level" integer) OWNER TO "postgres";


CREATE OR REPLACE FUNCTION "public"."xp_weights"() RETURNS "jsonb"
    LANGUAGE "sql" IMMUTABLE
    AS $$ select jsonb_build_object('album', 1200, 'song', 300, 'game', 400, 'day', 2000) $$;


ALTER FUNCTION "public"."xp_weights"() OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."album_market" (
    "album_id" "text" NOT NULL,
    "name" "text",
    "artist" "text",
    "release_id" "text",
    "price_minor" bigint,
    "currency" "text",
    "have" integer,
    "want" integer,
    "rating_avg" numeric(3,2),
    "rating_count" integer,
    "source" "text" DEFAULT 'discogs'::"text" NOT NULL,
    "fetched_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "score" integer
);


ALTER TABLE "public"."album_market" OWNER TO "postgres";


COMMENT ON COLUMN "public"."album_market"."score" IS 'Standing out of 100: Discogs community rating scaled and weighted by rating count.';



CREATE TABLE IF NOT EXISTS "public"."album_plays" (
    "album_id" "text" NOT NULL,
    "name" "text",
    "artist" "text",
    "plays" bigint,
    "source" "text" DEFAULT 'lastfm'::"text" NOT NULL,
    "fetched_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."album_plays" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."analytics_events" (
    "id" bigint NOT NULL,
    "user_id" "uuid",
    "name" "text" NOT NULL,
    "props" "jsonb" DEFAULT '{}'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."analytics_events" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."analytics_events_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."analytics_events_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."analytics_events_id_seq" OWNED BY "public"."analytics_events"."id";



CREATE TABLE IF NOT EXISTS "public"."app_state" (
    "user_id" "uuid" NOT NULL,
    "key" "text" NOT NULL,
    "value" "jsonb",
    "updated_at" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."app_state" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bid_war_bids" (
    "war_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "bids" "jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."bid_war_bids" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."bid_war_values" (
    "war_id" "uuid" NOT NULL,
    "album_id" "text" NOT NULL,
    "value" bigint NOT NULL
);


ALTER TABLE "public"."bid_war_values" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."blitz_seeds" (
    "match_id" "uuid" NOT NULL,
    "seed" bigint NOT NULL
);


ALTER TABLE "public"."blitz_seeds" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."blocks" (
    "blocker_id" "uuid" NOT NULL,
    "blocked_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "no_self_block" CHECK (("blocker_id" <> "blocked_id"))
);


ALTER TABLE "public"."blocks" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."catalogue_matches" (
    "cache_key" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "status" "text" NOT NULL,
    "match" "jsonb",
    "alts" "jsonb",
    "matched_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "catalogue_matches_cache_key_check" CHECK (("cache_key" ~ '^[a-f0-9]{64}$'::"text")),
    CONSTRAINT "catalogue_matches_kind_check" CHECK (("kind" = ANY (ARRAY['track'::"text", 'album'::"text"]))),
    CONSTRAINT "catalogue_matches_status_check" CHECK (("status" = ANY (ARRAY['ok'::"text", 'check'::"text", 'none'::"text"])))
);


ALTER TABLE "public"."catalogue_matches" OWNER TO "postgres";


CREATE SEQUENCE IF NOT EXISTS "public"."client_errors_id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


ALTER SEQUENCE "public"."client_errors_id_seq" OWNER TO "postgres";


ALTER SEQUENCE "public"."client_errors_id_seq" OWNED BY "public"."client_errors"."id";



CREATE TABLE IF NOT EXISTS "public"."collection" (
    "user_id" "uuid" NOT NULL,
    "album_id" "text" NOT NULL,
    "name" "text" NOT NULL,
    "artist" "text",
    "art" "text",
    "price" bigint NOT NULL,
    "bought_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "via_pick" boolean DEFAULT false NOT NULL,
    "finish" "text",
    "owned_finishes" "text"[] DEFAULT '{}'::"text"[] NOT NULL,
    "inscription" "text",
    "is_master" boolean DEFAULT false NOT NULL,
    CONSTRAINT "collection_price_check" CHECK (("price" >= 0))
);


ALTER TABLE "public"."collection" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."crate_feed" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "username" "text" NOT NULL,
    "avatar_url" "text",
    "kind" "text" NOT NULL,
    "album_id" "text" NOT NULL,
    "album_name" "text" NOT NULL,
    "album_art" "text",
    "album_artist" "text",
    "score" integer,
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."crate_feed" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feed_comments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "feed_id" "uuid",
    "user_id" "uuid" NOT NULL,
    "username" "text" NOT NULL,
    "avatar_url" "text",
    "body" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "album_id" "text",
    CONSTRAINT "feed_comments_target_check" CHECK ((("feed_id" IS NOT NULL) <> ("album_id" IS NOT NULL)))
);


ALTER TABLE "public"."feed_comments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."feed_likes" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "feed_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."feed_likes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."follows" (
    "follower_id" "uuid" NOT NULL,
    "following_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "follows_check" CHECK (("follower_id" <> "following_id"))
);


ALTER TABLE "public"."follows" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."game_bests" (
    "game" "text" NOT NULL,
    "mode" "text" NOT NULL,
    "artist_key" "text" DEFAULT '*'::"text" NOT NULL,
    "day" integer DEFAULT '-1'::integer NOT NULL,
    "user_id" "uuid" NOT NULL,
    "artist_label" "text",
    "score" integer NOT NULL,
    "elapsed_ms" integer NOT NULL,
    "run_id" "uuid",
    "achieved_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."game_bests" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."groove_members" (
    "groove_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "status" "text" DEFAULT 'member'::"text" NOT NULL,
    "invited_by" "uuid",
    "created_at" timestamp with time zone DEFAULT "now"(),
    "role" "text" DEFAULT 'member'::"text" NOT NULL,
    CONSTRAINT "groove_members_role_check" CHECK (("role" = ANY (ARRAY['president'::"text", 'vp'::"text", 'member'::"text"]))),
    CONSTRAINT "groove_members_status_check" CHECK (("status" = ANY (ARRAY['invited'::"text", 'member'::"text"])))
);


ALTER TABLE "public"."groove_members" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."leaderboard_times" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "username" "text" NOT NULL,
    "game_type" "text" NOT NULL,
    "mode_key" "text" NOT NULL,
    "mode_label" "text",
    "time_ms" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."leaderboard_times" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."liked_songs" (
    "user_id" "uuid" NOT NULL,
    "track_key" "text" NOT NULL,
    "name" "text",
    "artist" "text",
    "art" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."liked_songs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."listening_days" (
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "day" "date" NOT NULL,
    "k" "text" NOT NULL,
    "artist" "text" NOT NULL,
    "track" "text" NOT NULL,
    "album" "text",
    "track_uri" "text",
    "plays" integer DEFAULT 0 NOT NULL,
    "ms" bigint DEFAULT 0 NOT NULL,
    "source" "text" DEFAULT 'spotify-export'::"text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "listening_days_ms_check" CHECK (("ms" >= 0)),
    CONSTRAINT "listening_days_plays_check" CHECK (("plays" >= 0))
);


ALTER TABLE "public"."listening_days" OWNER TO "postgres";


COMMENT ON TABLE "public"."listening_days" IS 'Spotify export plays folded per local day and track, for Replay. Written only by listening_days_put().';



CREATE TABLE IF NOT EXISTS "public"."listening_plays" (
    "user_id" "uuid" NOT NULL,
    "k" "text" NOT NULL,
    "track" "text" NOT NULL,
    "artist" "text" NOT NULL,
    "album" "text",
    "track_uri" "text",
    "plays" integer DEFAULT 0 NOT NULL,
    "ms_played" bigint DEFAULT 0 NOT NULL,
    "first_played" timestamp with time zone,
    "last_played" timestamp with time zone,
    "source" "text" DEFAULT 'spotify-export'::"text" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."listening_plays" OWNER TO "postgres";


COMMENT ON TABLE "public"."listening_plays" IS 'One row per track per person, folded from their own Spotify/Last.fm export. Never written from the Spotify API.';



CREATE TABLE IF NOT EXISTS "public"."lists" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "title" "text" NOT NULL,
    "kind" "text" DEFAULT 'album'::"text" NOT NULL,
    "items" "jsonb" DEFAULT '[]'::"jsonb" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "lists_kind_check" CHECK (("kind" = ANY (ARRAY['album'::"text", 'song'::"text"])))
);


ALTER TABLE "public"."lists" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."lore_answers" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "item_kind" "text" NOT NULL,
    "item_id" "text" NOT NULL,
    "item_name" "text",
    "item_artist" "text",
    "item_art" "text",
    "question_id" "text" NOT NULL,
    "question_text" "text" NOT NULL,
    "choice" "text",
    "note" "text",
    "era" "text",
    "place" "text",
    "skipped" boolean DEFAULT false NOT NULL,
    "is_private" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "lore_answers_item_kind_check" CHECK (("item_kind" = ANY (ARRAY['album'::"text", 'song'::"text", 'artist'::"text"])))
);


ALTER TABLE "public"."lore_answers" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."messages" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "sender_id" "uuid" NOT NULL,
    "recipient_id" "uuid" NOT NULL,
    "body" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "read_at" timestamp with time zone,
    "pushed_at" timestamp with time zone,
    CONSTRAINT "messages_body_check" CHECK ((("char_length"("body") >= 1) AND ("char_length"("body") <= 1000)))
);


ALTER TABLE "public"."messages" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."milestone_claims" (
    "user_id" "uuid" NOT NULL,
    "key" "text" NOT NULL,
    "awarded" integer NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."milestone_claims" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."milestone_comp_items" (
    "user_id" "uuid" NOT NULL,
    "item_id" "text" NOT NULL,
    "key" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."milestone_comp_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."moment_likes" (
    "moment_id" "uuid" NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."moment_likes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."moments" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" DEFAULT "auth"."uid"() NOT NULL,
    "category" "text" NOT NULL,
    "track_id" "text" NOT NULL,
    "track_name" "text" NOT NULL,
    "artist" "text" NOT NULL,
    "album" "text",
    "art" "text",
    "featuring" "text",
    "start_ms" integer NOT NULL,
    "len_ms" integer NOT NULL,
    "peaks" "text",
    "likes" integer DEFAULT 0 NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "source" "text" DEFAULT 'deezer'::"text" NOT NULL,
    "video_id" "text",
    "duration_ms" integer,
    CONSTRAINT "moments_album_check" CHECK ((("album" IS NULL) OR ("char_length"("album") <= 200))),
    CONSTRAINT "moments_art_check" CHECK ((("art" IS NULL) OR ("art" ~ '^https://[a-z0-9-]+\.dzcdn\.net/'::"text"))),
    CONSTRAINT "moments_artist_check" CHECK ((("char_length"("artist") >= 1) AND ("char_length"("artist") <= 200))),
    CONSTRAINT "moments_category_check" CHECK (("category" = ANY (ARRAY['verse'::"text", 'feature'::"text", 'hook'::"text", 'beat'::"text", 'drop'::"text"]))),
    CONSTRAINT "moments_feature" CHECK ((("category" <> 'feature'::"text") OR ("featuring" IS NOT NULL))),
    CONSTRAINT "moments_featuring_check" CHECK ((("featuring" IS NULL) OR (("char_length"("featuring") >= 1) AND ("char_length"("featuring") <= 60)))),
    CONSTRAINT "moments_len_ms_check" CHECK ((("len_ms" >= 5000) AND ("len_ms" <= 30000))),
    CONSTRAINT "moments_peaks_check" CHECK ((("peaks" IS NULL) OR ("peaks" ~ '^[0-9a-z]{16,96}$'::"text"))),
    CONSTRAINT "moments_source" CHECK (((("source" = 'deezer'::"text") AND ("video_id" IS NULL) AND (("start_ms" >= 0) AND ("start_ms" <= 30000)) AND (("start_ms" + "len_ms") <= 30500)) OR (("source" = 'youtube'::"text") AND ("video_id" ~ '^[A-Za-z0-9_-]{11}$'::"text") AND (("duration_ms" >= 30000) AND ("duration_ms" <= 1200000)) AND ("start_ms" >= 0) AND (("start_ms" + "len_ms") <= ("duration_ms" + 500))))),
    CONSTRAINT "moments_track_id_check" CHECK (("track_id" ~ '^[0-9]{1,20}$'::"text")),
    CONSTRAINT "moments_track_name_check" CHECK ((("char_length"("track_name") >= 1) AND ("char_length"("track_name") <= 200)))
);


ALTER TABLE "public"."moments" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."notifications" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "actor_id" "uuid",
    "type" "text" NOT NULL,
    "data" "jsonb" DEFAULT '{}'::"jsonb",
    "read" boolean DEFAULT false,
    "created_at" timestamp with time zone DEFAULT "now"(),
    "pushed_at" timestamp with time zone
);


ALTER TABLE "public"."notifications" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."presence" (
    "user_id" "uuid" NOT NULL,
    "last_seen" timestamp with time zone DEFAULT "now"()
);


ALTER TABLE "public"."presence" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."push_subscriptions" (
    "endpoint" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "p256dh" "text" NOT NULL,
    "auth" "text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."push_subscriptions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rating_daily_inserts" (
    "user_id" "uuid" NOT NULL,
    "day" "date" NOT NULL,
    "kind" "text" NOT NULL,
    "n" integer DEFAULT 0 NOT NULL
);


ALTER TABLE "public"."rating_daily_inserts" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."rating_deletions" (
    "user_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "item_id" "text" NOT NULL,
    "deleted_ms" bigint NOT NULL,
    CONSTRAINT "rating_deletions_deleted_ms_check" CHECK (("deleted_ms" > 0)),
    CONSTRAINT "rating_deletions_kind_check" CHECK (("kind" = ANY (ARRAY['album'::"text", 'song'::"text"])))
);


ALTER TABLE "public"."rating_deletions" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."ratings" (
    "user_id" "uuid" NOT NULL,
    "kind" "text" NOT NULL,
    "item_id" "text" NOT NULL,
    "data" "jsonb" NOT NULL,
    "updated_at" timestamp with time zone DEFAULT "now"(),
    CONSTRAINT "ratings_kind_check" CHECK (("kind" = ANY (ARRAY['album'::"text", 'song'::"text"])))
);


ALTER TABLE "public"."ratings" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recall_daily" (
    "day" integer NOT NULL,
    "answer" "text" NOT NULL,
    "artist" "text"
);


ALTER TABLE "public"."recall_daily" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recall_results" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "user_id" "uuid" NOT NULL,
    "mode" "text" NOT NULL,
    "day" integer NOT NULL,
    "track" "text",
    "step" smallint,
    "reveal_seconds" smallint,
    "attempts" smallint,
    "score" integer DEFAULT 0 NOT NULL,
    "correct" boolean DEFAULT false NOT NULL,
    "songs" smallint,
    "best_streak" smallint,
    "verified" boolean DEFAULT false NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."recall_results" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recall_tutorial" (
    "user_id" "uuid" NOT NULL,
    "score" integer DEFAULT 0 NOT NULL,
    "correct" boolean DEFAULT false NOT NULL,
    "step" integer NOT NULL,
    "attempts" integer DEFAULT 1 NOT NULL,
    "elapsed_ms" integer NOT NULL,
    "server_ms" integer,
    "verified" boolean DEFAULT true NOT NULL,
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."recall_tutorial" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."recall_tutorial_runs" (
    "user_id" "uuid" NOT NULL,
    "started_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."recall_tutorial_runs" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."referrals" (
    "referred_id" "uuid" NOT NULL,
    "referrer_id" "uuid" NOT NULL,
    "code" "text" NOT NULL,
    "claimed_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "paid_at" timestamp with time zone,
    "referrer_award" bigint,
    "referred_award" bigint
);


ALTER TABLE "public"."referrals" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."reports" (
    "id" "uuid" DEFAULT "gen_random_uuid"() NOT NULL,
    "reporter_id" "uuid" NOT NULL,
    "target_kind" "text" NOT NULL,
    "target_id" "text" NOT NULL,
    "target_user_id" "uuid",
    "reason" "text" NOT NULL,
    "note" "text",
    "status" "text" DEFAULT 'open'::"text" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    "resolved_at" timestamp with time zone,
    "resolved_by" "uuid",
    "resolution" "text",
    CONSTRAINT "reports_status_check" CHECK (("status" = ANY (ARRAY['open'::"text", 'actioned'::"text", 'dismissed'::"text"]))),
    CONSTRAINT "reports_target_kind_check" CHECK (("target_kind" = ANY (ARRAY['user'::"text", 'lore'::"text", 'list'::"text", 'comment'::"text", 'groove'::"text", 'feed'::"text", 'moment'::"text"])))
);


ALTER TABLE "public"."reports" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."shop_items" (
    "kind" "text" NOT NULL,
    "key" "text" NOT NULL,
    "name" "text" NOT NULL,
    "cost" integer NOT NULL,
    CONSTRAINT "shop_items_cost_check" CHECK (("cost" >= 0)),
    CONSTRAINT "shop_items_kind_check" CHECK (("kind" = ANY (ARRAY['theme'::"text", 'banner'::"text", 'tag'::"text", 'flair'::"text", 'frame'::"text", 'boost'::"text"])))
);


ALTER TABLE "public"."shop_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."song_comment_likes" (
    "comment_id" "uuid" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL
);


ALTER TABLE "public"."song_comment_likes" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."spin_items" (
    "key" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "label" "text" NOT NULL,
    "amount" integer DEFAULT 0 NOT NULL,
    "ref" "text",
    "weight" integer NOT NULL,
    "tier" "text" DEFAULT 'common'::"text" NOT NULL,
    CONSTRAINT "spin_items_kind_check" CHECK (("kind" = ANY (ARRAY['discs'::"text", 'theme'::"text", 'banner'::"text", 'flair'::"text", 'frame'::"text", 'tag'::"text", 'picks'::"text"]))),
    CONSTRAINT "spin_items_tier_check" CHECK (("tier" = ANY (ARRAY['common'::"text", 'rare'::"text", 'epic'::"text", 'legendary'::"text", 'mythic'::"text"]))),
    CONSTRAINT "spin_items_weight_check" CHECK (("weight" > 0))
);


ALTER TABLE "public"."spin_items" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."spotify_matches" (
    "uri" "text" NOT NULL,
    "kind" "text" NOT NULL,
    "status" "text" NOT NULL,
    "match" "jsonb",
    "alts" "jsonb",
    "matched_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "spotify_matches_kind_check" CHECK (("kind" = ANY (ARRAY['track'::"text", 'album'::"text"]))),
    CONSTRAINT "spotify_matches_status_check" CHECK (("status" = ANY (ARRAY['ok'::"text", 'check'::"text", 'none'::"text"]))),
    CONSTRAINT "spotify_matches_uri_check" CHECK (("uri" ~ '^spotify:(track|album):[A-Za-z0-9]+$'::"text"))
);


ALTER TABLE "public"."spotify_matches" OWNER TO "postgres";


CREATE TABLE IF NOT EXISTS "public"."suggestions" (
    "kind" "text" NOT NULL,
    "user_id" "uuid" NOT NULL,
    "key" "text" NOT NULL,
    "label" "text" NOT NULL,
    "artist" "text",
    "album" "text",
    "album_id" "text",
    "art" "text",
    "note" "text",
    "created_at" timestamp with time zone DEFAULT "now"() NOT NULL,
    CONSTRAINT "suggestions_kind_check" CHECK (("kind" = ANY (ARRAY['song'::"text", 'tag'::"text"])))
);


ALTER TABLE "public"."suggestions" OWNER TO "postgres";


ALTER TABLE ONLY "public"."analytics_events" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."analytics_events_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."client_errors" ALTER COLUMN "id" SET DEFAULT "nextval"('"public"."client_errors_id_seq"'::"regclass");



ALTER TABLE ONLY "public"."album_market"
    ADD CONSTRAINT "album_market_pkey" PRIMARY KEY ("album_id");



ALTER TABLE ONLY "public"."album_plays"
    ADD CONSTRAINT "album_plays_pkey" PRIMARY KEY ("album_id");



ALTER TABLE ONLY "public"."analytics_events"
    ADD CONSTRAINT "analytics_events_pkey" PRIMARY KEY ("id");



ALTER TABLE "public"."analytics_events"
    ADD CONSTRAINT "analytics_events_size" CHECK ((("octet_length"(COALESCE(("props")::"text", ''::"text")) <= 4000) AND ("char_length"(COALESCE("name", ''::"text")) <= 80))) NOT VALID;



ALTER TABLE ONLY "public"."app_state"
    ADD CONSTRAINT "app_state_pkey" PRIMARY KEY ("user_id", "key");



ALTER TABLE "public"."app_state"
    ADD CONSTRAINT "app_state_value_size" CHECK (("octet_length"(("value")::"text") <= 2000000)) NOT VALID;



ALTER TABLE ONLY "public"."bid_war_bids"
    ADD CONSTRAINT "bid_war_bids_pkey" PRIMARY KEY ("war_id", "user_id");



ALTER TABLE ONLY "public"."bid_war_values"
    ADD CONSTRAINT "bid_war_values_pkey" PRIMARY KEY ("war_id", "album_id");



ALTER TABLE ONLY "public"."bid_wars"
    ADD CONSTRAINT "bid_wars_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."blitz_matches"
    ADD CONSTRAINT "blitz_matches_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."blitz_seeds"
    ADD CONSTRAINT "blitz_seeds_pkey" PRIMARY KEY ("match_id");



ALTER TABLE ONLY "public"."blocks"
    ADD CONSTRAINT "blocks_pkey" PRIMARY KEY ("blocker_id", "blocked_id");



ALTER TABLE ONLY "public"."catalogue_matches"
    ADD CONSTRAINT "catalogue_matches_pkey" PRIMARY KEY ("cache_key");



ALTER TABLE ONLY "public"."client_errors"
    ADD CONSTRAINT "client_errors_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."collection"
    ADD CONSTRAINT "collection_pkey" PRIMARY KEY ("user_id", "album_id");



ALTER TABLE ONLY "public"."crate_feed"
    ADD CONSTRAINT "crate_feed_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."crate_feed"
    ADD CONSTRAINT "crate_feed_user_album_unique" UNIQUE ("user_id", "album_id");



ALTER TABLE ONLY "public"."feed_comments"
    ADD CONSTRAINT "feed_comments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."feed_likes"
    ADD CONSTRAINT "feed_likes_feed_id_user_id_key" UNIQUE ("feed_id", "user_id");



ALTER TABLE ONLY "public"."feed_likes"
    ADD CONSTRAINT "feed_likes_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_pkey" PRIMARY KEY ("follower_id", "following_id");



ALTER TABLE ONLY "public"."game_bests"
    ADD CONSTRAINT "game_bests_pkey" PRIMARY KEY ("game", "mode", "artist_key", "day", "user_id");



ALTER TABLE ONLY "public"."game_runs"
    ADD CONSTRAINT "game_runs_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."groove_members"
    ADD CONSTRAINT "groove_members_pkey" PRIMARY KEY ("groove_id", "user_id");



ALTER TABLE ONLY "public"."grooves"
    ADD CONSTRAINT "grooves_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."leaderboard_times"
    ADD CONSTRAINT "leaderboard_times_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."liked_songs"
    ADD CONSTRAINT "liked_songs_pkey" PRIMARY KEY ("user_id", "track_key");



ALTER TABLE ONLY "public"."listening_days"
    ADD CONSTRAINT "listening_days_pkey" PRIMARY KEY ("user_id", "day", "k");



ALTER TABLE ONLY "public"."listening_plays"
    ADD CONSTRAINT "listening_plays_pkey" PRIMARY KEY ("user_id", "k");



ALTER TABLE "public"."lists"
    ADD CONSTRAINT "lists_items_size" CHECK ((("octet_length"(COALESCE(("items")::"text", ''::"text")) <= 1000000) AND ("char_length"(COALESCE("title", ''::"text")) <= 200))) NOT VALID;



ALTER TABLE ONLY "public"."lists"
    ADD CONSTRAINT "lists_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lore_answers"
    ADD CONSTRAINT "lore_answers_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."lore_answers"
    ADD CONSTRAINT "lore_answers_user_id_item_kind_item_id_question_id_key" UNIQUE ("user_id", "item_kind", "item_id", "question_id");



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."milestone_claims"
    ADD CONSTRAINT "milestone_claims_pkey" PRIMARY KEY ("user_id", "key");



ALTER TABLE ONLY "public"."milestone_comp_items"
    ADD CONSTRAINT "milestone_comp_items_pkey" PRIMARY KEY ("user_id", "item_id");



ALTER TABLE ONLY "public"."moment_likes"
    ADD CONSTRAINT "moment_likes_pkey" PRIMARY KEY ("moment_id", "user_id");



ALTER TABLE ONLY "public"."moments"
    ADD CONSTRAINT "moments_one_pick" UNIQUE ("user_id", "track_id", "category");



ALTER TABLE ONLY "public"."moments"
    ADD CONSTRAINT "moments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."presence"
    ADD CONSTRAINT "presence_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_username_key" UNIQUE ("username");



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_pkey" PRIMARY KEY ("endpoint");



ALTER TABLE ONLY "public"."rating_daily_inserts"
    ADD CONSTRAINT "rating_daily_inserts_pkey" PRIMARY KEY ("user_id", "day", "kind");



ALTER TABLE ONLY "public"."rating_deletions"
    ADD CONSTRAINT "rating_deletions_pkey" PRIMARY KEY ("user_id", "kind", "item_id");



ALTER TABLE "public"."ratings"
    ADD CONSTRAINT "ratings_data_size" CHECK (("octet_length"(COALESCE(("data")::"text", ''::"text")) <= 20000)) NOT VALID;



ALTER TABLE ONLY "public"."ratings"
    ADD CONSTRAINT "ratings_pkey" PRIMARY KEY ("user_id", "kind", "item_id");



ALTER TABLE ONLY "public"."recall_daily"
    ADD CONSTRAINT "recall_daily_pkey" PRIMARY KEY ("day");



ALTER TABLE ONLY "public"."recall_results"
    ADD CONSTRAINT "recall_results_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."recall_tutorial"
    ADD CONSTRAINT "recall_tutorial_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."recall_tutorial_runs"
    ADD CONSTRAINT "recall_tutorial_runs_pkey" PRIMARY KEY ("user_id");



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_pkey" PRIMARY KEY ("referred_id");



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_reporter_id_target_kind_target_id_key" UNIQUE ("reporter_id", "target_kind", "target_id");



ALTER TABLE ONLY "public"."shop_items"
    ADD CONSTRAINT "shop_items_pkey" PRIMARY KEY ("kind", "key");



ALTER TABLE ONLY "public"."song_comment_likes"
    ADD CONSTRAINT "song_comment_likes_pkey" PRIMARY KEY ("comment_id", "user_id");



ALTER TABLE ONLY "public"."song_comments"
    ADD CONSTRAINT "song_comments_pkey" PRIMARY KEY ("id");



ALTER TABLE ONLY "public"."spin_items"
    ADD CONSTRAINT "spin_items_pkey" PRIMARY KEY ("key");



ALTER TABLE ONLY "public"."spotify_matches"
    ADD CONSTRAINT "spotify_matches_pkey" PRIMARY KEY ("uri");



ALTER TABLE ONLY "public"."suggestions"
    ADD CONSTRAINT "suggestions_pkey" PRIMARY KEY ("kind", "user_id", "key");



CREATE INDEX "analytics_name_time_idx" ON "public"."analytics_events" USING "btree" ("name", "created_at" DESC);



CREATE INDEX "analytics_user_time_idx" ON "public"."analytics_events" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "bid_wars_initiator_idx" ON "public"."bid_wars" USING "btree" ("initiator_id", "status");



CREATE INDEX "bid_wars_opponent_idx" ON "public"."bid_wars" USING "btree" ("opponent_id", "status");



CREATE INDEX "blitz_initiator_idx" ON "public"."blitz_matches" USING "btree" ("initiator_id", "created_at" DESC);



CREATE INDEX "blitz_opponent_idx" ON "public"."blitz_matches" USING "btree" ("opponent_id", "created_at" DESC);



CREATE INDEX "client_errors_time_idx" ON "public"."client_errors" USING "btree" ("created_at" DESC);



CREATE INDEX "collection_album_idx" ON "public"."collection" USING "btree" ("album_id");



CREATE INDEX "collection_user_idx" ON "public"."collection" USING "btree" ("user_id", "bought_at" DESC);



CREATE INDEX "crate_feed_album_idx" ON "public"."crate_feed" USING "btree" ("album_id");



CREATE INDEX "crate_feed_created_idx" ON "public"."crate_feed" USING "btree" ("created_at" DESC);



CREATE INDEX "crate_feed_user_idx" ON "public"."crate_feed" USING "btree" ("user_id");



CREATE INDEX "feed_comments_album_idx" ON "public"."feed_comments" USING "btree" ("album_id", "created_at") WHERE ("album_id" IS NOT NULL);



CREATE INDEX "feed_comments_feed_idx" ON "public"."feed_comments" USING "btree" ("feed_id");



CREATE INDEX "feed_likes_feed_idx" ON "public"."feed_likes" USING "btree" ("feed_id");



CREATE INDEX "follows_follower_idx" ON "public"."follows" USING "btree" ("follower_id");



CREATE INDEX "follows_following_idx" ON "public"."follows" USING "btree" ("following_id");



CREATE INDEX "game_bests_board" ON "public"."game_bests" USING "btree" ("game", "mode", "artist_key", "day", "score" DESC, "elapsed_ms", "achieved_at");



CREATE INDEX "game_bests_user" ON "public"."game_bests" USING "btree" ("user_id");



CREATE UNIQUE INDEX "game_runs_one_daily" ON "public"."game_runs" USING "btree" ("user_id", "game", "mode", "day") WHERE ("day" IS NOT NULL);



CREATE INDEX "game_runs_user_recent" ON "public"."game_runs" USING "btree" ("user_id", "game", "started_at" DESC);



CREATE INDEX "groove_members_groove_idx" ON "public"."groove_members" USING "btree" ("groove_id");



CREATE INDEX "groove_members_user_idx" ON "public"."groove_members" USING "btree" ("user_id");



CREATE INDEX "leaderboard_times_game_idx" ON "public"."leaderboard_times" USING "btree" ("game_type", "time_ms");



CREATE INDEX "leaderboard_times_user_idx" ON "public"."leaderboard_times" USING "btree" ("user_id");



CREATE INDEX "listening_plays_last_idx" ON "public"."listening_plays" USING "btree" ("user_id", "last_played" DESC);



CREATE INDEX "listening_plays_top_idx" ON "public"."listening_plays" USING "btree" ("user_id", "plays" DESC);



CREATE INDEX "lists_user_idx" ON "public"."lists" USING "btree" ("user_id");



CREATE INDEX "lore_era_idx" ON "public"."lore_answers" USING "btree" ("user_id", "era") WHERE ("era" IS NOT NULL);



CREATE INDEX "lore_item_idx" ON "public"."lore_answers" USING "btree" ("item_kind", "item_id");



CREATE INDEX "lore_user_recent_idx" ON "public"."lore_answers" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "messages_recipient_idx" ON "public"."messages" USING "btree" ("recipient_id", "created_at" DESC);



CREATE INDEX "messages_thread_idx" ON "public"."messages" USING "btree" (LEAST("sender_id", "recipient_id"), GREATEST("sender_id", "recipient_id"), "created_at");



CREATE INDEX "moment_likes_user_idx" ON "public"."moment_likes" USING "btree" ("user_id");



CREATE INDEX "moments_cat_top_idx" ON "public"."moments" USING "btree" ("category", "likes" DESC, "created_at" DESC);



CREATE INDEX "moments_new_idx" ON "public"."moments" USING "btree" ("created_at" DESC);



CREATE INDEX "moments_top_idx" ON "public"."moments" USING "btree" ("likes" DESC, "created_at" DESC);



CREATE INDEX "notifications_user_idx" ON "public"."notifications" USING "btree" ("user_id", "created_at" DESC);



CREATE UNIQUE INDEX "profiles_referral_code_idx" ON "public"."profiles" USING "btree" ("referral_code") WHERE ("referral_code" IS NOT NULL);



CREATE INDEX "push_subscriptions_user_idx" ON "public"."push_subscriptions" USING "btree" ("user_id");



CREATE INDEX "ratings_user_idx" ON "public"."ratings" USING "btree" ("user_id");



CREATE INDEX "ratings_user_kind_idx" ON "public"."ratings" USING "btree" ("user_id", "kind");



CREATE UNIQUE INDEX "recall_daily_once" ON "public"."recall_results" USING "btree" ("user_id", "day") WHERE ("mode" = 'daily'::"text");



CREATE INDEX "recall_results_mine" ON "public"."recall_results" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "recall_tutorial_board_idx" ON "public"."recall_tutorial" USING "btree" ("score" DESC, "elapsed_ms", "created_at");



CREATE INDEX "referrals_referrer_idx" ON "public"."referrals" USING "btree" ("referrer_id", "paid_at");



CREATE INDEX "reports_open_idx" ON "public"."reports" USING "btree" ("created_at") WHERE ("status" = 'open'::"text");



CREATE INDEX "song_comments_key_idx" ON "public"."song_comments" USING "btree" ("song_key", "created_at" DESC);



CREATE INDEX "song_comments_user_idx" ON "public"."song_comments" USING "btree" ("user_id", "created_at" DESC);



CREATE INDEX "suggestions_kind_key_idx" ON "public"."suggestions" USING "btree" ("kind", "key");



CREATE INDEX "suggestions_kind_time_idx" ON "public"."suggestions" USING "btree" ("kind", "created_at" DESC);



CREATE OR REPLACE TRIGGER "app_state_key_cap_trg" BEFORE INSERT ON "public"."app_state" FOR EACH ROW EXECUTE FUNCTION "public"."app_state_key_cap"();



CREATE OR REPLACE TRIGGER "award_lore_disc" AFTER INSERT ON "public"."lore_answers" FOR EACH ROW EXECUTE FUNCTION "public"."award_lore_disc"();



CREATE OR REPLACE TRIGGER "boost_profile_awards_trg" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."boost_profile_awards"();



CREATE OR REPLACE TRIGGER "client_errors_guard_trg" BEFORE INSERT ON "public"."client_errors" FOR EACH ROW EXECUTE FUNCTION "public"."client_errors_guard"();



CREATE OR REPLACE TRIGGER "crate_feed_guard_trg" BEFORE INSERT OR UPDATE ON "public"."crate_feed" FOR EACH ROW EXECUTE FUNCTION "public"."crate_feed_guard"();



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."analytics_events" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('analytics', 'skip', 'user_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."crate_feed" FOR EACH ROW EXECUTE FUNCTION "public"."crate_feed_row_cap"();



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."feed_comments" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('comment', 'raise', 'user_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."follows" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('follow', 'raise', 'follower_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."grooves" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('groove', 'raise', 'owner_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."leaderboard_times" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('lb', 'skip', 'user_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."liked_songs" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('liked', 'skip', 'user_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."listening_plays" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('plays', 'skip', 'user_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."lists" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('list', 'raise', 'user_id');



CREATE OR REPLACE TRIGGER "daily_row_cap_trg" BEFORE INSERT ON "public"."lore_answers" FOR EACH ROW EXECUTE FUNCTION "public"."daily_row_cap"('lore', 'raise', 'user_id');



CREATE OR REPLACE TRIGGER "guard_client_notification_trg" BEFORE INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."guard_client_notification"();



CREATE OR REPLACE TRIGGER "guard_deleted_rating_trg" BEFORE INSERT OR UPDATE ON "public"."ratings" FOR EACH ROW EXECUTE FUNCTION "public"."guard_deleted_rating"();



CREATE OR REPLACE TRIGGER "guard_rating_state_trg" BEFORE INSERT OR UPDATE ON "public"."app_state" FOR EACH ROW EXECUTE FUNCTION "public"."guard_rating_state"();



CREATE OR REPLACE TRIGGER "limit_comp_claims_trg" BEFORE INSERT ON "public"."milestone_claims" FOR EACH ROW EXECUTE FUNCTION "public"."limit_comp_claims"();



CREATE OR REPLACE TRIGGER "moment_likes_count" AFTER INSERT OR DELETE ON "public"."moment_likes" FOR EACH ROW EXECUTE FUNCTION "public"."moment_likes_count"();



CREATE OR REPLACE TRIGGER "moments_before_insert" BEFORE INSERT ON "public"."moments" FOR EACH ROW EXECUTE FUNCTION "public"."moments_before_insert"();



CREATE OR REPLACE TRIGGER "note_rating_delete_trg" AFTER DELETE ON "public"."ratings" FOR EACH ROW EXECUTE FUNCTION "public"."note_rating_delete"();



CREATE OR REPLACE TRIGGER "notify_admins_of_report_trg" AFTER INSERT ON "public"."reports" FOR EACH ROW EXECUTE FUNCTION "public"."notify_admins_of_report"();



CREATE OR REPLACE TRIGGER "pin_daily_missions_trg" BEFORE UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."pin_daily_missions"();



CREATE OR REPLACE TRIGGER "pin_groove_role" BEFORE INSERT OR UPDATE ON "public"."groove_members" FOR EACH ROW EXECUTE FUNCTION "public"."pin_groove_role"();



CREATE OR REPLACE TRIGGER "pin_profile_cosmetics_on_insert_trg" BEFORE INSERT ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."pin_profile_cosmetics_on_insert"();



CREATE OR REPLACE TRIGGER "pin_profile_economy_trg" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."pin_profile_economy"();



CREATE OR REPLACE TRIGGER "pin_profile_social_trg" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."pin_profile_social"();



CREATE OR REPLACE TRIGGER "pin_replay_unlocked_trg" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."pin_replay_unlocked"();



CREATE OR REPLACE TRIGGER "push_fanout" AFTER INSERT ON "public"."messages" FOR EACH ROW EXECUTE FUNCTION "public"."push_fanout"();



CREATE OR REPLACE TRIGGER "push_fanout" AFTER INSERT ON "public"."notifications" FOR EACH ROW EXECUTE FUNCTION "public"."push_fanout"();



CREATE OR REPLACE TRIGGER "rating_daily_cap_trg" BEFORE INSERT ON "public"."ratings" FOR EACH ROW EXECUTE FUNCTION "public"."rating_daily_cap"();



CREATE OR REPLACE TRIGGER "rating_state_lock" BEFORE INSERT OR UPDATE ON "public"."app_state" FOR EACH STATEMENT EXECUTE FUNCTION "public"."lock_rating_sync"();



CREATE OR REPLACE TRIGGER "rating_sync_lock" BEFORE INSERT OR DELETE OR UPDATE ON "public"."ratings" FOR EACH STATEMENT EXECUTE FUNCTION "public"."lock_rating_sync"();



CREATE OR REPLACE TRIGGER "report_derive_target_trg" BEFORE INSERT OR UPDATE OF "target_kind", "target_id", "target_user_id" ON "public"."reports" FOR EACH ROW EXECUTE FUNCTION "public"."report_derive_target"();



CREATE OR REPLACE TRIGGER "song_comment_autohide_trg" AFTER INSERT ON "public"."reports" FOR EACH ROW EXECUTE FUNCTION "public"."song_comment_autohide"();



CREATE OR REPLACE TRIGGER "song_comment_like_count_trg" AFTER INSERT OR DELETE ON "public"."song_comment_likes" FOR EACH ROW EXECUTE FUNCTION "public"."song_comment_like_count"();



CREATE OR REPLACE TRIGGER "text_filter_trg" BEFORE INSERT OR UPDATE ON "public"."feed_comments" FOR EACH ROW EXECUTE FUNCTION "public"."reject_abusive_text"('body');



CREATE OR REPLACE TRIGGER "text_filter_trg" BEFORE INSERT OR UPDATE ON "public"."grooves" FOR EACH ROW EXECUTE FUNCTION "public"."reject_abusive_text"('name');



CREATE OR REPLACE TRIGGER "text_filter_trg" BEFORE INSERT OR UPDATE ON "public"."lists" FOR EACH ROW EXECUTE FUNCTION "public"."reject_abusive_text"('title');



CREATE OR REPLACE TRIGGER "text_filter_trg" BEFORE INSERT OR UPDATE ON "public"."moments" FOR EACH ROW EXECUTE FUNCTION "public"."reject_abusive_text"('featuring');



CREATE OR REPLACE TRIGGER "text_filter_trg" BEFORE INSERT OR UPDATE OF "username", "bio" ON "public"."profiles" FOR EACH ROW WHEN ((CURRENT_USER = ANY (ARRAY['authenticated'::"name", 'anon'::"name"]))) EXECUTE FUNCTION "public"."reject_abusive_text"('username', 'bio');



CREATE OR REPLACE TRIGGER "text_filter_trg" BEFORE INSERT OR UPDATE ON "public"."suggestions" FOR EACH ROW EXECUTE FUNCTION "public"."reject_abusive_text"('label', 'note');



CREATE OR REPLACE TRIGGER "unpost_deleted_album_trg" AFTER DELETE ON "public"."ratings" FOR EACH ROW EXECUTE FUNCTION "public"."unpost_deleted_album"();



CREATE OR REPLACE TRIGGER "unpublish_private_feed_trg" AFTER UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."unpublish_private_feed"();



CREATE OR REPLACE TRIGGER "zz_level_floor_trg" BEFORE INSERT OR UPDATE ON "public"."profiles" FOR EACH ROW EXECUTE FUNCTION "public"."hold_level_floor"();



ALTER TABLE ONLY "public"."analytics_events"
    ADD CONSTRAINT "analytics_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."app_state"
    ADD CONSTRAINT "app_state_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bid_war_bids"
    ADD CONSTRAINT "bid_war_bids_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bid_war_bids"
    ADD CONSTRAINT "bid_war_bids_war_id_fkey" FOREIGN KEY ("war_id") REFERENCES "public"."bid_wars"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bid_war_values"
    ADD CONSTRAINT "bid_war_values_war_id_fkey" FOREIGN KEY ("war_id") REFERENCES "public"."bid_wars"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bid_wars"
    ADD CONSTRAINT "bid_wars_initiator_id_fkey" FOREIGN KEY ("initiator_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."bid_wars"
    ADD CONSTRAINT "bid_wars_opponent_id_fkey" FOREIGN KEY ("opponent_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."blitz_matches"
    ADD CONSTRAINT "blitz_matches_initiator_id_fkey" FOREIGN KEY ("initiator_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."blitz_matches"
    ADD CONSTRAINT "blitz_matches_opponent_id_fkey" FOREIGN KEY ("opponent_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."blitz_seeds"
    ADD CONSTRAINT "blitz_seeds_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "public"."blitz_matches"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."blocks"
    ADD CONSTRAINT "blocks_blocked_id_fkey" FOREIGN KEY ("blocked_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."blocks"
    ADD CONSTRAINT "blocks_blocker_id_fkey" FOREIGN KEY ("blocker_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."client_errors"
    ADD CONSTRAINT "client_errors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."collection"
    ADD CONSTRAINT "collection_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."crate_feed"
    ADD CONSTRAINT "crate_feed_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feed_comments"
    ADD CONSTRAINT "feed_comments_feed_id_fkey" FOREIGN KEY ("feed_id") REFERENCES "public"."crate_feed"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feed_comments"
    ADD CONSTRAINT "feed_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feed_likes"
    ADD CONSTRAINT "feed_likes_feed_id_fkey" FOREIGN KEY ("feed_id") REFERENCES "public"."crate_feed"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."feed_likes"
    ADD CONSTRAINT "feed_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_follower_id_fkey" FOREIGN KEY ("follower_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."follows"
    ADD CONSTRAINT "follows_following_id_fkey" FOREIGN KEY ("following_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_bests"
    ADD CONSTRAINT "game_bests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."game_runs"
    ADD CONSTRAINT "game_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."groove_members"
    ADD CONSTRAINT "groove_members_groove_id_fkey" FOREIGN KEY ("groove_id") REFERENCES "public"."grooves"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."groove_members"
    ADD CONSTRAINT "groove_members_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."groove_members"
    ADD CONSTRAINT "groove_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."grooves"
    ADD CONSTRAINT "grooves_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."leaderboard_times"
    ADD CONSTRAINT "leaderboard_times_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."liked_songs"
    ADD CONSTRAINT "liked_songs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listening_days"
    ADD CONSTRAINT "listening_days_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."listening_plays"
    ADD CONSTRAINT "listening_plays_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lists"
    ADD CONSTRAINT "lists_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."lore_answers"
    ADD CONSTRAINT "lore_answers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_recipient_id_fkey" FOREIGN KEY ("recipient_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."messages"
    ADD CONSTRAINT "messages_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."milestone_claims"
    ADD CONSTRAINT "milestone_claims_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."milestone_comp_items"
    ADD CONSTRAINT "milestone_comp_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."moment_likes"
    ADD CONSTRAINT "moment_likes_moment_id_fkey" FOREIGN KEY ("moment_id") REFERENCES "public"."moments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."moment_likes"
    ADD CONSTRAINT "moment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."moments"
    ADD CONSTRAINT "moments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."notifications"
    ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."presence"
    ADD CONSTRAINT "presence_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id");



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_id_fkey" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."profiles"
    ADD CONSTRAINT "profiles_referred_by_fkey" FOREIGN KEY ("referred_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."push_subscriptions"
    ADD CONSTRAINT "push_subscriptions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."rating_daily_inserts"
    ADD CONSTRAINT "rating_daily_inserts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."rating_deletions"
    ADD CONSTRAINT "rating_deletions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."ratings"
    ADD CONSTRAINT "ratings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recall_results"
    ADD CONSTRAINT "recall_results_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recall_tutorial_runs"
    ADD CONSTRAINT "recall_tutorial_runs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."recall_tutorial"
    ADD CONSTRAINT "recall_tutorial_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_referred_id_fkey" FOREIGN KEY ("referred_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."referrals"
    ADD CONSTRAINT "referrals_referrer_id_fkey" FOREIGN KEY ("referrer_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_reporter_id_fkey" FOREIGN KEY ("reporter_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."reports"
    ADD CONSTRAINT "reports_target_user_id_fkey" FOREIGN KEY ("target_user_id") REFERENCES "auth"."users"("id") ON DELETE SET NULL;



ALTER TABLE ONLY "public"."song_comment_likes"
    ADD CONSTRAINT "song_comment_likes_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "public"."song_comments"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."song_comment_likes"
    ADD CONSTRAINT "song_comment_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."song_comments"
    ADD CONSTRAINT "song_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



ALTER TABLE ONLY "public"."suggestions"
    ADD CONSTRAINT "suggestions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "auth"."users"("id") ON DELETE CASCADE;



CREATE POLICY "admins update reports" ON "public"."reports" FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND "profiles"."is_admin"))));



ALTER TABLE "public"."album_market" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."album_plays" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."analytics_events" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "anyone reads prices" ON "public"."shop_items" FOR SELECT USING (true);



CREATE POLICY "anyone reads the odds" ON "public"."spin_items" FOR SELECT USING (true);



CREATE POLICY "anyone reports a crash" ON "public"."client_errors" FOR INSERT WITH CHECK (true);



ALTER TABLE "public"."app_state" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "app_state owner read" ON "public"."app_state" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "app_state owner write" ON "public"."app_state" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."bid_war_bids" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."bid_war_values" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."bid_wars" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."blitz_matches" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "blitz_matches_select_mine" ON "public"."blitz_matches" FOR SELECT TO "authenticated" USING ((("initiator_id" = "auth"."uid"()) OR ("opponent_id" = "auth"."uid"())));



ALTER TABLE "public"."blitz_seeds" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."blocks" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."catalogue_matches" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."client_errors" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."collection" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "collections are public" ON "public"."collection" FOR SELECT USING (true);



CREATE POLICY "comments delete own" ON "public"."feed_comments" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "comments insert own" ON "public"."feed_comments" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "comments public read" ON "public"."feed_comments" FOR SELECT USING (true);



ALTER TABLE "public"."crate_feed" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "delete own lore" ON "public"."lore_answers" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "feed delete own" ON "public"."crate_feed" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "feed insert own" ON "public"."crate_feed" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "feed public read" ON "public"."crate_feed" FOR SELECT USING (true);



CREATE POLICY "feed update own" ON "public"."crate_feed" FOR UPDATE USING (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."feed_comments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."feed_likes" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "file own reports" ON "public"."reports" FOR INSERT WITH CHECK (("auth"."uid"() = "reporter_id"));



ALTER TABLE "public"."follows" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "follows are public to read" ON "public"."follows" FOR SELECT USING (true);



ALTER TABLE "public"."game_bests" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "game_bests_read" ON "public"."game_bests" FOR SELECT USING (true);



ALTER TABLE "public"."game_runs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "game_runs_own" ON "public"."game_runs" FOR SELECT USING (("user_id" = "auth"."uid"()));



CREATE POLICY "groove members readable" ON "public"."groove_members" FOR SELECT USING (true);



ALTER TABLE "public"."groove_members" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "groove_members_delete_self_or_leader" ON "public"."groove_members" AS RESTRICTIVE FOR DELETE TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR "public"."groove_is_leader"("groove_id")));



CREATE POLICY "groove_members_insert_self_or_leader" ON "public"."groove_members" AS RESTRICTIVE FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) OR "public"."groove_is_leader"("groove_id")));



CREATE POLICY "groove_members_select_leader_or_self" ON "public"."groove_members" FOR SELECT TO "authenticated" USING ((("user_id" = "auth"."uid"()) OR "public"."groove_is_leader"("groove_id")));



ALTER TABLE "public"."grooves" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "grooves readable" ON "public"."grooves" FOR SELECT USING (true);



CREATE POLICY "invite or self-join" ON "public"."groove_members" FOR INSERT WITH CHECK ((("auth"."uid"() = "user_id") OR ("auth"."uid"() = ( SELECT "g"."owner_id"
   FROM "public"."grooves" "g"
  WHERE ("g"."id" = "groove_members"."groove_id")))));



CREATE POLICY "leaderboard insert own" ON "public"."leaderboard_times" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "leaderboard read" ON "public"."leaderboard_times" FOR SELECT USING (true);



ALTER TABLE "public"."leaderboard_times" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "leave or owner removes" ON "public"."groove_members" FOR DELETE USING ((("auth"."uid"() = "user_id") OR ("auth"."uid"() = ( SELECT "g"."owner_id"
   FROM "public"."grooves" "g"
  WHERE ("g"."id" = "groove_members"."groove_id")))));



CREATE POLICY "like as yourself" ON "public"."song_comment_likes" FOR INSERT WITH CHECK ((("user_id" = "auth"."uid"()) AND (NOT (EXISTS ( SELECT 1
   FROM "public"."song_comments" "c"
  WHERE (("c"."id" = "song_comment_likes"."comment_id") AND ("c"."user_id" = "auth"."uid"())))))));



ALTER TABLE "public"."liked_songs" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "liked_songs_delete" ON "public"."liked_songs" FOR DELETE USING (("user_id" = "auth"."uid"()));



CREATE POLICY "liked_songs_insert" ON "public"."liked_songs" FOR INSERT WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "liked_songs_select" ON "public"."liked_songs" FOR SELECT USING ((("user_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "liked_songs"."user_id") AND "p"."likes_public")))));



CREATE POLICY "likes delete own" ON "public"."feed_likes" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "likes insert own" ON "public"."feed_likes" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "likes public read" ON "public"."feed_likes" FOR SELECT USING (true);



ALTER TABLE "public"."listening_days" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."listening_plays" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."lists" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "lists are public to read" ON "public"."lists" FOR SELECT USING (true);



CREATE POLICY "log own events" ON "public"."analytics_events" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



ALTER TABLE "public"."lore_answers" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "manage own blocks" ON "public"."blocks" USING (("auth"."uid"() = "blocker_id")) WITH CHECK (("auth"."uid"() = "blocker_id"));



ALTER TABLE "public"."messages" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."milestone_claims" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."milestone_comp_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "moment likes delete own" ON "public"."moment_likes" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "moment likes insert own" ON "public"."moment_likes" FOR INSERT TO "authenticated" WITH CHECK ((("user_id" = "auth"."uid"()) AND (NOT (EXISTS ( SELECT 1
   FROM "public"."moments" "m"
  WHERE (("m"."id" = "moment_likes"."moment_id") AND ("m"."user_id" = "auth"."uid"())))))));



CREATE POLICY "moment likes readable" ON "public"."moment_likes" FOR SELECT USING (true);



ALTER TABLE "public"."moment_likes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."moments" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "moments delete own" ON "public"."moments" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "moments insert own" ON "public"."moments" FOR INSERT TO "authenticated" WITH CHECK (("user_id" = "auth"."uid"()));



CREATE POLICY "moments readable" ON "public"."moments" FOR SELECT USING (true);



ALTER TABLE "public"."notifications" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "own listening days delete" ON "public"."listening_days" FOR DELETE TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "own listening days read" ON "public"."listening_days" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



CREATE POLICY "own listening only" ON "public"."listening_plays" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "own milestone claims" ON "public"."milestone_claims" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "owner deletes groove" ON "public"."grooves" FOR DELETE USING (("auth"."uid"() = "owner_id"));



CREATE POLICY "owner updates groove" ON "public"."grooves" FOR UPDATE USING (("auth"."uid"() = "owner_id"));



CREATE POLICY "participants read wars" ON "public"."bid_wars" FOR SELECT USING ((("auth"."uid"() = "initiator_id") OR ("auth"."uid"() = "opponent_id")));



ALTER TABLE "public"."presence" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."profiles" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "profiles are public to read" ON "public"."profiles" FOR SELECT USING (true);



ALTER TABLE "public"."push_subscriptions" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rating_daily_inserts" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."rating_deletions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "rating_deletions_own" ON "public"."rating_deletions" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."ratings" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "ratings delete own" ON "public"."ratings" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "ratings insert own" ON "public"."ratings" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "ratings select friends or public" ON "public"."ratings" FOR SELECT USING ((EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "ratings"."user_id") AND (("p"."ratings_visibility" = 'public'::"text") OR (("p"."ratings_visibility" = 'friends'::"text") AND (EXISTS ( SELECT 1
           FROM "public"."follows" "a"
          WHERE (("a"."follower_id" = "auth"."uid"()) AND ("a"."following_id" = "ratings"."user_id")))) AND (EXISTS ( SELECT 1
           FROM "public"."follows" "b"
          WHERE (("b"."follower_id" = "ratings"."user_id") AND ("b"."following_id" = "auth"."uid"()))))))))));



CREATE POLICY "ratings select own" ON "public"."ratings" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "ratings update own" ON "public"."ratings" FOR UPDATE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "read own bids, theirs after resolve" ON "public"."bid_war_bids" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (EXISTS ( SELECT 1
   FROM "public"."bid_wars" "w"
  WHERE (("w"."id" = "bid_war_bids"."war_id") AND ("w"."status" = 'resolved'::"text") AND (("auth"."uid"() = "w"."initiator_id") OR ("auth"."uid"() = "w"."opponent_id")))))));



CREATE POLICY "read own events" ON "public"."analytics_events" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "read own lore and public lore" ON "public"."lore_answers" FOR SELECT USING ((("auth"."uid"() = "user_id") OR (("is_private" = false) AND ("skipped" = false))));



CREATE POLICY "read own messages" ON "public"."messages" FOR SELECT USING ((("auth"."uid"() = "sender_id") OR ("auth"."uid"() = "recipient_id")));



CREATE POLICY "read own push subscriptions" ON "public"."push_subscriptions" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "read own reports or all if admin" ON "public"."reports" FOR SELECT USING ((("auth"."uid"() = "reporter_id") OR (EXISTS ( SELECT 1
   FROM "public"."profiles"
  WHERE (("profiles"."id" = "auth"."uid"()) AND "profiles"."is_admin")))));



ALTER TABLE "public"."recall_daily" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."recall_results" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "recall_results_select_mine" ON "public"."recall_results" FOR SELECT TO "authenticated" USING (("user_id" = "auth"."uid"()));



ALTER TABLE "public"."recall_tutorial" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "recall_tutorial_read" ON "public"."recall_tutorial" FOR SELECT USING (true);



ALTER TABLE "public"."recall_tutorial_runs" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."referrals" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "referrals visible to both sides" ON "public"."referrals" FOR SELECT USING ((("auth"."uid"() = "referred_id") OR ("auth"."uid"() = "referrer_id")));



ALTER TABLE "public"."reports" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."shop_items" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "song comment likes readable" ON "public"."song_comment_likes" FOR SELECT USING (true);



CREATE POLICY "song comments deletable by owner or admin" ON "public"."song_comments" FOR DELETE USING ((("user_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND "p"."is_admin")))));



CREATE POLICY "song comments readable" ON "public"."song_comments" FOR SELECT USING (((NOT "hidden") OR ("user_id" = "auth"."uid"()) OR (EXISTS ( SELECT 1
   FROM "public"."profiles" "p"
  WHERE (("p"."id" = "auth"."uid"()) AND "p"."is_admin")))));



ALTER TABLE "public"."song_comment_likes" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."song_comments" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."spin_items" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."spotify_matches" ENABLE ROW LEVEL SECURITY;


ALTER TABLE "public"."suggestions" ENABLE ROW LEVEL SECURITY;


CREATE POLICY "suggestions are public" ON "public"."suggestions" FOR SELECT USING (true);



CREATE POLICY "unlike as yourself" ON "public"."song_comment_likes" FOR DELETE USING (("user_id" = "auth"."uid"()));



CREATE POLICY "update own lore" ON "public"."lore_answers" FOR UPDATE USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "user updates own membership" ON "public"."groove_members" FOR UPDATE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users create grooves" ON "public"."grooves" FOR INSERT WITH CHECK (("auth"."uid"() = "owner_id"));



CREATE POLICY "users create notifications as actor" ON "public"."notifications" FOR INSERT WITH CHECK (("auth"."uid"() = "actor_id"));



CREATE POLICY "users create own follows" ON "public"."follows" FOR INSERT WITH CHECK (("auth"."uid"() = "follower_id"));



CREATE POLICY "users delete own follows" ON "public"."follows" FOR DELETE USING (("auth"."uid"() = "follower_id"));



CREATE POLICY "users delete own notifications" ON "public"."notifications" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users insert own profile" ON "public"."profiles" FOR INSERT WITH CHECK (("auth"."uid"() = "id"));



CREATE POLICY "users read own notifications" ON "public"."notifications" FOR SELECT USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users update own notifications" ON "public"."notifications" FOR UPDATE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "users update own profile" ON "public"."profiles" FOR UPDATE USING (("auth"."uid"() = "id"));



CREATE POLICY "users write own lists" ON "public"."lists" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "users write own ratings" ON "public"."ratings" USING (("auth"."uid"() = "user_id")) WITH CHECK (("auth"."uid"() = "user_id"));



CREATE POLICY "withdraw your own suggestion" ON "public"."suggestions" FOR DELETE USING (("auth"."uid"() = "user_id"));



CREATE POLICY "write own lore" ON "public"."lore_answers" FOR INSERT WITH CHECK (("auth"."uid"() = "user_id"));





ALTER PUBLICATION "supabase_realtime" OWNER TO "postgres";






ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public"."bid_wars";









GRANT USAGE ON SCHEMA "public" TO "postgres";
GRANT USAGE ON SCHEMA "public" TO "anon";
GRANT USAGE ON SCHEMA "public" TO "authenticated";
GRANT USAGE ON SCHEMA "public" TO "service_role";











































































































































































GRANT ALL ON TABLE "public"."game_runs" TO "anon";
GRANT ALL ON TABLE "public"."game_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."game_runs" TO "service_role";



REVOKE ALL ON FUNCTION "public"."_game_keep_best"("p_run" "public"."game_runs", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_game_keep_best"("p_run" "public"."game_runs", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."_game_rank"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer, "p_me" "uuid", "p_friends" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_game_rank"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_score" integer, "p_ms" integer, "p_me" "uuid", "p_friends" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."_recall_tutorial_rank"("p_score" integer, "p_ms" integer, "p_at" timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."_recall_tutorial_rank"("p_score" integer, "p_ms" integer, "p_at" timestamp with time zone) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_reports"("p_status" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_reports"("p_status" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_reports"("p_status" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_resolve"("p_kind" "text", "p_target" "text", "p_action" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_resolve"("p_kind" "text", "p_target" "text", "p_action" "text", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_resolve"("p_kind" "text", "p_target" "text", "p_action" "text", "p_note" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."admin_unsuspend"("p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."admin_unsuspend"("p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."admin_unsuspend"("p_user" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."album_match_key"("p_name" "text", "p_artist" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."album_match_key"("p_name" "text", "p_artist" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."album_match_key"("p_name" "text", "p_artist" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."analytics_questions"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."analytics_questions"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."analytics_questions"("p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."analytics_summary"("p_days" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."analytics_summary"("p_days" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."analytics_summary"("p_days" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."app_state_key_cap"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."app_state_key_cap"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."app_state_key_cap"() TO "service_role";



GRANT ALL ON FUNCTION "public"."award_lore_disc"() TO "anon";
GRANT ALL ON FUNCTION "public"."award_lore_disc"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."award_lore_disc"() TO "service_role";



GRANT ALL ON TABLE "public"."bid_wars" TO "anon";
GRANT ALL ON TABLE "public"."bid_wars" TO "authenticated";
GRANT ALL ON TABLE "public"."bid_wars" TO "service_role";



REVOKE ALL ON FUNCTION "public"."bid_war_create_from"("p_initiator" "uuid", "p_opponent" "uuid", "p_records" "jsonb", "p_mode" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bid_war_create_from"("p_initiator" "uuid", "p_opponent" "uuid", "p_records" "jsonb", "p_mode" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."bid_war_decline"("p_war" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bid_war_decline"("p_war" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."bid_war_decline"("p_war" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."bid_war_pool"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bid_war_pool"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."bid_war_submit"("p_war" "uuid", "p_bids" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."bid_war_submit"("p_war" "uuid", "p_bids" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."bid_war_submit"("p_war" "uuid", "p_bids" "jsonb") TO "service_role";



GRANT ALL ON TABLE "public"."blitz_matches" TO "anon";
GRANT ALL ON TABLE "public"."blitz_matches" TO "authenticated";
GRANT ALL ON TABLE "public"."blitz_matches" TO "service_role";



REVOKE ALL ON FUNCTION "public"."blitz_create"("p_opponent" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."blitz_create"("p_opponent" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."blitz_create"("p_opponent" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."blitz_record"("p_other" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."blitz_record"("p_other" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."blitz_record"("p_other" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."blitz_start"("p_match" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."blitz_start"("p_match" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."blitz_start"("p_match" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."blitz_submit"("p_match" "uuid", "p_score" integer, "p_streak" integer, "p_correct" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."blitz_submit"("p_match" "uuid", "p_score" integer, "p_streak" integer, "p_correct" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."blitz_submit"("p_match" "uuid", "p_score" integer, "p_streak" integer, "p_correct" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."boost_profile_awards"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."boost_profile_awards"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."can_message"("p_recipient" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."can_message"("p_recipient" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."can_message"("p_recipient" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."cert_rank"("p_tier" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cert_rank"("p_tier" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."cert_rank"("p_tier" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."cert_rank"("p_tier" "text") TO "anon";



REVOKE ALL ON FUNCTION "public"."cert_tier_for"("p_marks" integer, "p_owned" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."cert_tier_for"("p_marks" integer, "p_owned" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."cert_tier_for"("p_marks" integer, "p_owned" boolean) TO "service_role";
GRANT ALL ON FUNCTION "public"."cert_tier_for"("p_marks" integer, "p_owned" boolean) TO "anon";



REVOKE ALL ON FUNCTION "public"."client_errors_guard"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."client_errors_guard"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_buy_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_buy_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_certs"("p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_certs"("p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_certs"("p_user" "uuid") TO "service_role";
GRANT ALL ON FUNCTION "public"."collection_certs"("p_user" "uuid") TO "anon";



REVOKE ALL ON FUNCTION "public"."collection_claim_pick_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_claim_pick_from"("p_user" "uuid", "p_album_id" "text", "p_name" "text", "p_artist" "text", "p_art" "text", "p_price" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_inscribe"("p_album" "text", "p_text" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_inscribe"("p_album" "text", "p_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_inscribe"("p_album" "text", "p_text" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_leaderboard"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_leaderboard"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_leaderboard"("p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_marks"("p_user" "uuid", "p_album" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_marks"("p_user" "uuid", "p_album" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_marks"("p_user" "uuid", "p_album" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."collection_marks"("p_user" "uuid", "p_album" "text") TO "anon";



REVOKE ALL ON FUNCTION "public"."collection_net_worth"("p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_net_worth"("p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_net_worth"("p_user" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_press"("p_album" "text", "p_finish" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_press"("p_album" "text", "p_finish" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_press"("p_album" "text", "p_finish" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_sell"("p_album_id" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_sell"("p_album_id" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_sell"("p_album_id" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_set_finish"("p_album" "text", "p_finish" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_set_finish"("p_album" "text", "p_finish" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_set_finish"("p_album" "text", "p_finish" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."collection_set_master"("p_album" "text", "p_on" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."collection_set_master"("p_album" "text", "p_on" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."collection_set_master"("p_album" "text", "p_on" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."crate_feed_guard"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."crate_feed_guard"() TO "service_role";



GRANT ALL ON FUNCTION "public"."crate_feed_row_cap"() TO "anon";
GRANT ALL ON FUNCTION "public"."crate_feed_row_cap"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."crate_feed_row_cap"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."daily_missions_claim"("p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."daily_missions_claim"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."daily_missions_claim"("p_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."daily_missions_defs"() TO "anon";
GRANT ALL ON FUNCTION "public"."daily_missions_defs"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."daily_missions_defs"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."daily_missions_status"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."daily_missions_status"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."daily_missions_status"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."daily_row_cap"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."daily_row_cap"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."daily_row_cap"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."delete_my_data"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."delete_my_data"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."delete_my_data"() TO "service_role";



GRANT ALL ON FUNCTION "public"."find_user_by_username"("uname" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."find_user_by_username"("uname" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."find_user_by_username"("uname" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."finish_spec"("p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."finish_spec"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."finish_spec"("p_key" "text") TO "service_role";
GRANT ALL ON FUNCTION "public"."finish_spec"("p_key" "text") TO "anon";



GRANT ALL ON FUNCTION "public"."game_board"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_friends" boolean, "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."game_board"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_friends" boolean, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_board"("p_game" "text", "p_mode" "text", "p_artist" "text", "p_day" integer, "p_friends" boolean, "p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."game_board_artists"("p_game" "text", "p_mode" "text", "p_q" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."game_board_artists"("p_game" "text", "p_mode" "text", "p_q" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_board_artists"("p_game" "text", "p_mode" "text", "p_q" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."game_finish"("p_run" "uuid", "p_result" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."game_finish"("p_run" "uuid", "p_result" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_finish"("p_run" "uuid", "p_result" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."game_play_cap"("p_game" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."game_play_cap"("p_game" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_play_cap"("p_game" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."game_plays_left"("p_game" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."game_plays_left"("p_game" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_plays_left"("p_game" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."game_score"("p_game" "text", "p_mode" "text", "p_r" "jsonb", "p_ms" integer, "p_user" "uuid", "p_day" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."game_score"("p_game" "text", "p_mode" "text", "p_r" "jsonb", "p_ms" integer, "p_user" "uuid", "p_day" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."game_spec"("p_game" "text", "p_mode" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."game_spec"("p_game" "text", "p_mode" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_spec"("p_game" "text", "p_mode" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."game_start"("p_game" "text", "p_mode" "text", "p_artist_key" "text", "p_artist_label" "text", "p_day" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."game_start"("p_game" "text", "p_mode" "text", "p_artist_key" "text", "p_artist_label" "text", "p_day" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_start"("p_game" "text", "p_mode" "text", "p_artist_key" "text", "p_artist_label" "text", "p_day" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."game_start_run"("p_game" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."game_start_run"("p_game" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."game_start_run"("p_game" "text") TO "service_role";



GRANT ALL ON TABLE "public"."grooves" TO "anon";
GRANT ALL ON TABLE "public"."grooves" TO "authenticated";
GRANT ALL ON TABLE "public"."grooves" TO "service_role";



REVOKE ALL ON FUNCTION "public"."groove_create"("p_name" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."groove_create"("p_name" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."groove_create"("p_name" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."groove_is_leader"("p_groove" "uuid", "p_user" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."groove_is_leader"("p_groove" "uuid", "p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."groove_is_leader"("p_groove" "uuid", "p_user" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."groove_remove_member"("p_groove" "uuid", "p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."groove_remove_member"("p_groove" "uuid", "p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."groove_remove_member"("p_groove" "uuid", "p_user" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."groove_role_of"("p_groove" "uuid", "p_user" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."groove_role_of"("p_groove" "uuid", "p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."groove_role_of"("p_groove" "uuid", "p_user" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."groove_set_role"("p_groove" "uuid", "p_user" "uuid", "p_role" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."groove_set_role"("p_groove" "uuid", "p_user" "uuid", "p_role" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."groove_set_role"("p_groove" "uuid", "p_user" "uuid", "p_role" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_client_notification"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_client_notification"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."guard_client_notification"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_deleted_rating"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_deleted_rating"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."guard_rating_state"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."guard_rating_state"() TO "service_role";



GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "anon";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."handle_new_user"() TO "service_role";



GRANT ALL ON FUNCTION "public"."hold_level_floor"() TO "anon";
GRANT ALL ON FUNCTION "public"."hold_level_floor"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."hold_level_floor"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_abusive_text"("p" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."is_abusive_text"("p" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_abusive_text"("p" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."is_admin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_admin"() TO "service_role";



GRANT ALL ON FUNCTION "public"."is_push_endpoint"("p_endpoint" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."is_push_endpoint"("p_endpoint" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."is_push_endpoint"("p_endpoint" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."level_for_xp"("p_xp" bigint) TO "anon";
GRANT ALL ON FUNCTION "public"."level_for_xp"("p_xp" bigint) TO "authenticated";
GRANT ALL ON FUNCTION "public"."level_for_xp"("p_xp" bigint) TO "service_role";



REVOKE ALL ON FUNCTION "public"."limit_comp_claims"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."limit_comp_claims"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."listening_days_put"("p_rows" "jsonb") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."listening_days_put"("p_rows" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."listening_days_put"("p_rows" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text", "p_uri" "text", "p_ms" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text", "p_uri" "text", "p_ms" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text", "p_uri" "text", "p_ms" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."listening_note_play"("p_k" "text", "p_track" "text", "p_artist" "text", "p_album" "text", "p_uri" "text", "p_ms" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."lock_rating_sync"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."lock_rating_sync"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."mark_message_read"("p_message_id" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."mark_message_read"("p_message_id" "uuid") TO "anon";
GRANT ALL ON FUNCTION "public"."mark_message_read"("p_message_id" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."mark_message_read"("p_message_id" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."moment_likes_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."moment_likes_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."moment_likes_count"() TO "service_role";



GRANT ALL ON FUNCTION "public"."moments_before_insert"() TO "anon";
GRANT ALL ON FUNCTION "public"."moments_before_insert"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."moments_before_insert"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_conversations"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_conversations"() TO "anon";
GRANT ALL ON FUNCTION "public"."my_conversations"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_conversations"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."my_sealed_albums"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."my_sealed_albums"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."my_sealed_albums"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."note_rating_delete"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."note_rating_delete"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."notification_guard_facts"("p_actor" "uuid", "p_groove" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notification_guard_facts"("p_actor" "uuid", "p_groove" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."notification_guard_facts"("p_actor" "uuid", "p_groove" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."notify_admins_of_report"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."notify_admins_of_report"() TO "service_role";



GRANT ALL ON FUNCTION "public"."pin_daily_missions"() TO "anon";
GRANT ALL ON FUNCTION "public"."pin_daily_missions"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."pin_daily_missions"() TO "service_role";



GRANT ALL ON FUNCTION "public"."pin_groove_role"() TO "anon";
GRANT ALL ON FUNCTION "public"."pin_groove_role"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."pin_groove_role"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."pin_profile_cosmetics_on_insert"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pin_profile_cosmetics_on_insert"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."pin_profile_cosmetics_on_insert"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."pin_profile_economy"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pin_profile_economy"() TO "service_role";



GRANT ALL ON FUNCTION "public"."pin_profile_is_admin"() TO "anon";
GRANT ALL ON FUNCTION "public"."pin_profile_is_admin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."pin_profile_is_admin"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."pin_profile_social"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."pin_profile_social"() TO "service_role";



GRANT ALL ON FUNCTION "public"."pin_replay_unlocked"() TO "anon";
GRANT ALL ON FUNCTION "public"."pin_replay_unlocked"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."pin_replay_unlocked"() TO "service_role";



GRANT ALL ON FUNCTION "public"."push_fanout"() TO "anon";
GRANT ALL ON FUNCTION "public"."push_fanout"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."push_fanout"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."push_subscribe"("p_endpoint" "text", "p_p256dh" "text", "p_auth" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."push_subscribe"("p_endpoint" "text", "p_p256dh" "text", "p_auth" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."push_subscribe"("p_endpoint" "text", "p_p256dh" "text", "p_auth" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."push_unsubscribe"("p_endpoint" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."push_unsubscribe"("p_endpoint" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."push_unsubscribe"("p_endpoint" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rating_daily_cap"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rating_daily_cap"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."rating_daily_cap"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."rating_delete"("p_kind" "text", "p_item_id" "text", "p_deleted_ms" bigint, "p_owner" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rating_delete"("p_kind" "text", "p_item_id" "text", "p_deleted_ms" bigint, "p_owner" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rating_delete"("p_kind" "text", "p_item_id" "text", "p_deleted_ms" bigint, "p_owner" "uuid") TO "service_role";



REVOKE ALL ON FUNCTION "public"."rating_insert_allowed"("p_user" "uuid", "p_kind" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."rating_insert_allowed"("p_user" "uuid", "p_kind" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rating_insert_allowed"("p_user" "uuid", "p_kind" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."rating_item_stamp"("p_data" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."rating_item_stamp"("p_data" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."rating_item_stamp"("p_data" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_norm"("p" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_norm"("p" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_norm"("p" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_points"("p_step" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_points"("p_step" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_points"("p_step" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_points"("p_step" integer, "p_elapsed_ms" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_points"("p_step" integer, "p_elapsed_ms" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_points"("p_step" integer, "p_elapsed_ms" integer) TO "service_role";
GRANT ALL ON FUNCTION "public"."recall_points"("p_step" integer, "p_elapsed_ms" integer) TO "anon";



REVOKE ALL ON FUNCTION "public"."recall_session"("p_score" integer, "p_songs" integer, "p_streak" integer, "p_avg_reveal" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_session"("p_score" integer, "p_songs" integer, "p_streak" integer, "p_avg_reveal" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_session"("p_score" integer, "p_songs" integer, "p_streak" integer, "p_avg_reveal" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_state"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_state"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_state"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean) TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean, "p_elapsed_ms" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean, "p_elapsed_ms" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_submit"("p_day" integer, "p_mode" "text", "p_guess" "text", "p_step" integer, "p_attempts" integer, "p_claim" "text", "p_correct" boolean, "p_elapsed_ms" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."recall_tutorial_answer"() TO "anon";
GRANT ALL ON FUNCTION "public"."recall_tutorial_answer"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_tutorial_answer"() TO "service_role";



GRANT ALL ON FUNCTION "public"."recall_tutorial_board"("p_friends" boolean, "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."recall_tutorial_board"("p_friends" boolean, "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_tutorial_board"("p_friends" boolean, "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_tutorial_start"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_tutorial_start"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_tutorial_start"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."recall_tutorial_submit"("p_guess" "text", "p_step" integer, "p_attempts" integer, "p_elapsed_ms" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recall_tutorial_submit"("p_guess" "text", "p_step" integer, "p_attempts" integer, "p_elapsed_ms" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recall_tutorial_submit"("p_guess" "text", "p_step" integer, "p_attempts" integer, "p_elapsed_ms" integer) TO "service_role";



GRANT ALL ON TABLE "public"."client_errors" TO "anon";
GRANT ALL ON TABLE "public"."client_errors" TO "authenticated";
GRANT ALL ON TABLE "public"."client_errors" TO "service_role";



REVOKE ALL ON FUNCTION "public"."recent_errors"("p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."recent_errors"("p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."recent_errors"("p_limit" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."referral_claim"("p_code" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."referral_claim"("p_code" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."referral_claim"("p_code" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."referral_my_code"() TO "anon";
GRANT ALL ON FUNCTION "public"."referral_my_code"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."referral_my_code"() TO "service_role";



GRANT ALL ON FUNCTION "public"."referral_settle"() TO "anon";
GRANT ALL ON FUNCTION "public"."referral_settle"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."referral_settle"() TO "service_role";



GRANT ALL ON FUNCTION "public"."referral_spec"() TO "anon";
GRANT ALL ON FUNCTION "public"."referral_spec"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."referral_spec"() TO "service_role";



GRANT ALL ON FUNCTION "public"."referral_state"() TO "anon";
GRANT ALL ON FUNCTION "public"."referral_state"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."referral_state"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."reject_abusive_text"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."reject_abusive_text"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."replay_listening"("p_from" "date", "p_to" "date") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replay_listening"("p_from" "date", "p_to" "date") TO "authenticated";
GRANT ALL ON FUNCTION "public"."replay_listening"("p_from" "date", "p_to" "date") TO "service_role";



REVOKE ALL ON FUNCTION "public"."replay_listening_index"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."replay_listening_index"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."replay_listening_index"() TO "service_role";



GRANT ALL ON FUNCTION "public"."report_derive_target"() TO "anon";
GRANT ALL ON FUNCTION "public"."report_derive_target"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."report_derive_target"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."report_target_owner"("p_kind" "text", "p_target" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."report_target_owner"("p_kind" "text", "p_target" "text") TO "service_role";



GRANT ALL ON TABLE "public"."song_comments" TO "anon";
GRANT ALL ON TABLE "public"."song_comments" TO "authenticated";
GRANT ALL ON TABLE "public"."song_comments" TO "service_role";



REVOKE ALL ON FUNCTION "public"."song_comment_add"("p_key" "text", "p_body" "text", "p_at_ms" integer, "p_title" "text", "p_artist" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."song_comment_add"("p_key" "text", "p_body" "text", "p_at_ms" integer, "p_title" "text", "p_artist" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."song_comment_add"("p_key" "text", "p_body" "text", "p_at_ms" integer, "p_title" "text", "p_artist" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."song_comment_autohide"() TO "anon";
GRANT ALL ON FUNCTION "public"."song_comment_autohide"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."song_comment_autohide"() TO "service_role";



GRANT ALL ON FUNCTION "public"."song_comment_like_count"() TO "anon";
GRANT ALL ON FUNCTION "public"."song_comment_like_count"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."song_comment_like_count"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."spin_free_available"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."spin_free_available"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."spin_free_available"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."suggestion_add"("p_kind" "text", "p_label" "text", "p_artist" "text", "p_album" "text", "p_album_id" "text", "p_art" "text", "p_note" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suggestion_add"("p_kind" "text", "p_label" "text", "p_artist" "text", "p_album" "text", "p_album_id" "text", "p_art" "text", "p_note" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."suggestion_add"("p_kind" "text", "p_label" "text", "p_artist" "text", "p_album" "text", "p_album_id" "text", "p_art" "text", "p_note" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."suggestion_key"("p_text" "text") TO "anon";
GRANT ALL ON FUNCTION "public"."suggestion_key"("p_text" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."suggestion_key"("p_text" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."suggestion_list"("p_kind" "text", "p_q" "text", "p_limit" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suggestion_list"("p_kind" "text", "p_q" "text", "p_limit" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."suggestion_list"("p_kind" "text", "p_q" "text", "p_limit" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."suggestion_list"("p_kind" "text", "p_q" "text", "p_limit" integer) TO "service_role";



REVOKE ALL ON FUNCTION "public"."suggestion_quota"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suggestion_quota"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."suggestion_quota"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."suggestion_remove"("p_kind" "text", "p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."suggestion_remove"("p_kind" "text", "p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."suggestion_remove"("p_kind" "text", "p_key" "text") TO "service_role";



GRANT ALL ON FUNCTION "public"."unpost_deleted_album"() TO "anon";
GRANT ALL ON FUNCTION "public"."unpost_deleted_album"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."unpost_deleted_album"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."unpublish_private_feed"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."unpublish_private_feed"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_activate_double"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_activate_double"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_activate_double"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_award_game"("p_game" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_award_game"("p_game" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_award_game"("p_game" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_buy"("p_kind" "text", "p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_buy"("p_kind" "text", "p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_buy"("p_kind" "text", "p_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_claim_milestone"("p_key" "text") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_claim_milestone"("p_key" "text") TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_claim_milestone"("p_key" "text") TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_daily_login"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_daily_login"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_daily_login"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_level"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_level"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_level"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_record_rating"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_record_rating"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_record_rating"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_spin"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_spin"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_spin"() TO "service_role";



GRANT ALL ON TABLE "public"."profiles" TO "anon";
GRANT ALL ON TABLE "public"."profiles" TO "authenticated";
GRANT ALL ON TABLE "public"."profiles" TO "service_role";



REVOKE ALL ON FUNCTION "public"."wallet_state"() FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."wallet_state"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."wallet_state"() TO "service_role";



REVOKE ALL ON FUNCTION "public"."war_award"("p_user" "uuid", "p_amount" integer) FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."war_award"("p_user" "uuid", "p_amount" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."xp_awards_total"("p" "jsonb") TO "anon";
GRANT ALL ON FUNCTION "public"."xp_awards_total"("p" "jsonb") TO "authenticated";
GRANT ALL ON FUNCTION "public"."xp_awards_total"("p" "jsonb") TO "service_role";



REVOKE ALL ON FUNCTION "public"."xp_bonus_for"("p_user" "uuid") FROM PUBLIC;
GRANT ALL ON FUNCTION "public"."xp_bonus_for"("p_user" "uuid") TO "authenticated";
GRANT ALL ON FUNCTION "public"."xp_bonus_for"("p_user" "uuid") TO "service_role";



GRANT ALL ON FUNCTION "public"."xp_floor"("p_level" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."xp_floor"("p_level" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."xp_floor"("p_level" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."xp_step"("p_level" integer) TO "anon";
GRANT ALL ON FUNCTION "public"."xp_step"("p_level" integer) TO "authenticated";
GRANT ALL ON FUNCTION "public"."xp_step"("p_level" integer) TO "service_role";



GRANT ALL ON FUNCTION "public"."xp_weights"() TO "anon";
GRANT ALL ON FUNCTION "public"."xp_weights"() TO "authenticated";
GRANT ALL ON FUNCTION "public"."xp_weights"() TO "service_role";
























GRANT ALL ON TABLE "public"."album_market" TO "anon";
GRANT ALL ON TABLE "public"."album_market" TO "authenticated";
GRANT ALL ON TABLE "public"."album_market" TO "service_role";



GRANT ALL ON TABLE "public"."album_plays" TO "anon";
GRANT ALL ON TABLE "public"."album_plays" TO "authenticated";
GRANT ALL ON TABLE "public"."album_plays" TO "service_role";



GRANT ALL ON TABLE "public"."analytics_events" TO "anon";
GRANT ALL ON TABLE "public"."analytics_events" TO "authenticated";
GRANT ALL ON TABLE "public"."analytics_events" TO "service_role";



GRANT ALL ON SEQUENCE "public"."analytics_events_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."analytics_events_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."analytics_events_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."app_state" TO "anon";
GRANT ALL ON TABLE "public"."app_state" TO "authenticated";
GRANT ALL ON TABLE "public"."app_state" TO "service_role";



GRANT ALL ON TABLE "public"."bid_war_bids" TO "anon";
GRANT ALL ON TABLE "public"."bid_war_bids" TO "authenticated";
GRANT ALL ON TABLE "public"."bid_war_bids" TO "service_role";



GRANT ALL ON TABLE "public"."bid_war_values" TO "anon";
GRANT ALL ON TABLE "public"."bid_war_values" TO "authenticated";
GRANT ALL ON TABLE "public"."bid_war_values" TO "service_role";



GRANT ALL ON TABLE "public"."blitz_seeds" TO "anon";
GRANT ALL ON TABLE "public"."blitz_seeds" TO "authenticated";
GRANT ALL ON TABLE "public"."blitz_seeds" TO "service_role";



GRANT ALL ON TABLE "public"."blocks" TO "anon";
GRANT ALL ON TABLE "public"."blocks" TO "authenticated";
GRANT ALL ON TABLE "public"."blocks" TO "service_role";



GRANT ALL ON TABLE "public"."catalogue_matches" TO "service_role";



GRANT ALL ON SEQUENCE "public"."client_errors_id_seq" TO "anon";
GRANT ALL ON SEQUENCE "public"."client_errors_id_seq" TO "authenticated";
GRANT ALL ON SEQUENCE "public"."client_errors_id_seq" TO "service_role";



GRANT ALL ON TABLE "public"."collection" TO "anon";
GRANT ALL ON TABLE "public"."collection" TO "authenticated";
GRANT ALL ON TABLE "public"."collection" TO "service_role";



GRANT ALL ON TABLE "public"."crate_feed" TO "anon";
GRANT ALL ON TABLE "public"."crate_feed" TO "authenticated";
GRANT ALL ON TABLE "public"."crate_feed" TO "service_role";



GRANT ALL ON TABLE "public"."feed_comments" TO "anon";
GRANT ALL ON TABLE "public"."feed_comments" TO "authenticated";
GRANT ALL ON TABLE "public"."feed_comments" TO "service_role";



GRANT ALL ON TABLE "public"."feed_likes" TO "anon";
GRANT ALL ON TABLE "public"."feed_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."feed_likes" TO "service_role";



GRANT ALL ON TABLE "public"."follows" TO "anon";
GRANT ALL ON TABLE "public"."follows" TO "authenticated";
GRANT ALL ON TABLE "public"."follows" TO "service_role";



GRANT ALL ON TABLE "public"."game_bests" TO "anon";
GRANT ALL ON TABLE "public"."game_bests" TO "authenticated";
GRANT ALL ON TABLE "public"."game_bests" TO "service_role";



GRANT ALL ON TABLE "public"."groove_members" TO "anon";
GRANT ALL ON TABLE "public"."groove_members" TO "authenticated";
GRANT ALL ON TABLE "public"."groove_members" TO "service_role";



GRANT ALL ON TABLE "public"."leaderboard_times" TO "anon";
GRANT ALL ON TABLE "public"."leaderboard_times" TO "authenticated";
GRANT ALL ON TABLE "public"."leaderboard_times" TO "service_role";



GRANT ALL ON TABLE "public"."liked_songs" TO "anon";
GRANT ALL ON TABLE "public"."liked_songs" TO "authenticated";
GRANT ALL ON TABLE "public"."liked_songs" TO "service_role";



GRANT ALL ON TABLE "public"."listening_days" TO "anon";
GRANT ALL ON TABLE "public"."listening_days" TO "authenticated";
GRANT ALL ON TABLE "public"."listening_days" TO "service_role";



GRANT ALL ON TABLE "public"."listening_plays" TO "anon";
GRANT ALL ON TABLE "public"."listening_plays" TO "authenticated";
GRANT ALL ON TABLE "public"."listening_plays" TO "service_role";



GRANT ALL ON TABLE "public"."lists" TO "anon";
GRANT ALL ON TABLE "public"."lists" TO "authenticated";
GRANT ALL ON TABLE "public"."lists" TO "service_role";



GRANT ALL ON TABLE "public"."lore_answers" TO "anon";
GRANT ALL ON TABLE "public"."lore_answers" TO "authenticated";
GRANT ALL ON TABLE "public"."lore_answers" TO "service_role";



GRANT ALL ON TABLE "public"."messages" TO "anon";
GRANT ALL ON TABLE "public"."messages" TO "authenticated";
GRANT ALL ON TABLE "public"."messages" TO "service_role";



GRANT ALL ON TABLE "public"."milestone_claims" TO "anon";
GRANT ALL ON TABLE "public"."milestone_claims" TO "authenticated";
GRANT ALL ON TABLE "public"."milestone_claims" TO "service_role";



GRANT ALL ON TABLE "public"."milestone_comp_items" TO "anon";
GRANT ALL ON TABLE "public"."milestone_comp_items" TO "authenticated";
GRANT ALL ON TABLE "public"."milestone_comp_items" TO "service_role";



GRANT ALL ON TABLE "public"."moment_likes" TO "anon";
GRANT ALL ON TABLE "public"."moment_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."moment_likes" TO "service_role";



GRANT ALL ON TABLE "public"."moments" TO "anon";
GRANT ALL ON TABLE "public"."moments" TO "authenticated";
GRANT ALL ON TABLE "public"."moments" TO "service_role";



GRANT ALL ON TABLE "public"."notifications" TO "anon";
GRANT ALL ON TABLE "public"."notifications" TO "authenticated";
GRANT ALL ON TABLE "public"."notifications" TO "service_role";



GRANT ALL ON TABLE "public"."presence" TO "anon";
GRANT ALL ON TABLE "public"."presence" TO "authenticated";
GRANT ALL ON TABLE "public"."presence" TO "service_role";



GRANT ALL ON TABLE "public"."push_subscriptions" TO "anon";
GRANT ALL ON TABLE "public"."push_subscriptions" TO "authenticated";
GRANT ALL ON TABLE "public"."push_subscriptions" TO "service_role";



GRANT ALL ON TABLE "public"."rating_daily_inserts" TO "anon";
GRANT ALL ON TABLE "public"."rating_daily_inserts" TO "authenticated";
GRANT ALL ON TABLE "public"."rating_daily_inserts" TO "service_role";



GRANT ALL ON TABLE "public"."rating_deletions" TO "service_role";
GRANT SELECT ON TABLE "public"."rating_deletions" TO "authenticated";



GRANT ALL ON TABLE "public"."ratings" TO "anon";
GRANT ALL ON TABLE "public"."ratings" TO "authenticated";
GRANT ALL ON TABLE "public"."ratings" TO "service_role";



GRANT ALL ON TABLE "public"."recall_daily" TO "anon";
GRANT ALL ON TABLE "public"."recall_daily" TO "authenticated";
GRANT ALL ON TABLE "public"."recall_daily" TO "service_role";



GRANT ALL ON TABLE "public"."recall_results" TO "anon";
GRANT ALL ON TABLE "public"."recall_results" TO "authenticated";
GRANT ALL ON TABLE "public"."recall_results" TO "service_role";



GRANT ALL ON TABLE "public"."recall_tutorial" TO "anon";
GRANT ALL ON TABLE "public"."recall_tutorial" TO "authenticated";
GRANT ALL ON TABLE "public"."recall_tutorial" TO "service_role";



GRANT ALL ON TABLE "public"."recall_tutorial_runs" TO "anon";
GRANT ALL ON TABLE "public"."recall_tutorial_runs" TO "authenticated";
GRANT ALL ON TABLE "public"."recall_tutorial_runs" TO "service_role";



GRANT ALL ON TABLE "public"."referrals" TO "anon";
GRANT ALL ON TABLE "public"."referrals" TO "authenticated";
GRANT ALL ON TABLE "public"."referrals" TO "service_role";



GRANT ALL ON TABLE "public"."reports" TO "anon";
GRANT ALL ON TABLE "public"."reports" TO "authenticated";
GRANT ALL ON TABLE "public"."reports" TO "service_role";



GRANT ALL ON TABLE "public"."shop_items" TO "anon";
GRANT ALL ON TABLE "public"."shop_items" TO "authenticated";
GRANT ALL ON TABLE "public"."shop_items" TO "service_role";



GRANT ALL ON TABLE "public"."song_comment_likes" TO "anon";
GRANT ALL ON TABLE "public"."song_comment_likes" TO "authenticated";
GRANT ALL ON TABLE "public"."song_comment_likes" TO "service_role";



GRANT ALL ON TABLE "public"."spin_items" TO "anon";
GRANT ALL ON TABLE "public"."spin_items" TO "authenticated";
GRANT ALL ON TABLE "public"."spin_items" TO "service_role";



GRANT ALL ON TABLE "public"."spotify_matches" TO "anon";
GRANT ALL ON TABLE "public"."spotify_matches" TO "authenticated";
GRANT ALL ON TABLE "public"."spotify_matches" TO "service_role";



GRANT ALL ON TABLE "public"."suggestions" TO "anon";
GRANT ALL ON TABLE "public"."suggestions" TO "authenticated";
GRANT ALL ON TABLE "public"."suggestions" TO "service_role";









ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON SEQUENCES TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON FUNCTIONS TO "service_role";






ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "postgres";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "anon";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "authenticated";
ALTER DEFAULT PRIVILEGES FOR ROLE "postgres" IN SCHEMA "public" GRANT ALL ON TABLES TO "service_role";































