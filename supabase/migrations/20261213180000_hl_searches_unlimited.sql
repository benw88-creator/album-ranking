-- 1.0.2 (owner, 2026-12-13): Higher or Lower's Wikipedia Searches runs are unlimited;
-- Own Ratings keeps three a day. The client now calls game_start_run('higherlower')
-- for a ratings run only, so the server's cap of three counts ratings runs alone.
-- A friend challenge is always a Wikipedia Searches run, so arcade_challenge_start
-- stops spending one of the day's ratings runs. Nothing else in the function changes.
--
-- Idempotent: patches the live definition in place only while it still spends a run.
-- Lab only (every 2026121* migration is). Rollback:
-- supabase/rollback/20261213180000_hl_searches_unlimited_rollback.sql
do $mig$
declare v text;
begin
  v := pg_get_functiondef('public.arcade_challenge_start(uuid)'::regprocedure);
  if position($x$game_start_run('higherlower')$x$ in v) = 0 then return; end if;
  v := replace(v, $x$  -- Higher or Lower: a challenge go is one of the day's three runs.
  if c.game = 'higherlower' then
    v_runs := public.game_start_run('higherlower');
    if not coalesce((v_runs->>'allowed')::boolean, false) then
      return jsonb_build_object('error', 'no_runs', 'remaining', 0);
    end if;
  end if;$x$, $x$  -- Higher or Lower: a challenge is a Wikipedia Searches run, and those are unlimited
  -- (1.0.2, 20261213180000_hl_searches_unlimited). No daily run is spent.$x$);
  if position($x$game_start_run('higherlower')$x$ in v) > 0 then
    raise exception 'arcade_challenge_start: expected run-spending block not found';
  end if;
  execute v;
end
$mig$;
