-- Today and its daily (Lore) questions are removed from the app (owner, 2026-12-06),
-- so the "Answer 5 Lore questions" mission could never be completed. Drop it from the
-- one list both daily_missions_status() and daily_missions_claim() read.
-- Idempotent. lore_answers, award_lore_disc and every stored answer are kept untouched.
-- Rollback: supabase/rollback/20261206120000_missions_drop_lore.sql
create or replace function public.daily_missions_defs()
returns table(key text, label text, target integer, reward integer)
language sql immutable
as $$
  values
    ('rank3',   'Rank 3 albums today',        3, 2500),
    ('buy1',    'Buy a record',                1, 2000),
    ('game1',   'Play a minigame',             1, 1500),
    ('songs5',  'Rate 5 songs today',          5, 1500),
    ('login1',  'Open the app',                1, 1000)
$$;
