-- Rollback of 20261213180000_hl_searches_unlimited: a Higher or Lower challenge go
-- spends one of the day's three runs again.
do $mig$
declare v text;
begin
  v := pg_get_functiondef('public.arcade_challenge_start(uuid)'::regprocedure);
  if position($x$game_start_run('higherlower')$x$ in v) > 0 then return; end if;
  v := replace(v, $x$  -- Higher or Lower: a challenge is a Wikipedia Searches run, and those are unlimited
  -- (1.0.2, 20261213180000_hl_searches_unlimited). No daily run is spent.$x$, $x$  -- Higher or Lower: a challenge go is one of the day's three runs.
  if c.game = 'higherlower' then
    v_runs := public.game_start_run('higherlower');
    if not coalesce((v_runs->>'allowed')::boolean, false) then
      return jsonb_build_object('error', 'no_runs', 'remaining', 0);
    end if;
  end if;$x$);
  if position($x$game_start_run('higherlower')$x$ in v) = 0 then
    raise exception 'rollback: patched block not found';
  end if;
  execute v;
end
$mig$;
