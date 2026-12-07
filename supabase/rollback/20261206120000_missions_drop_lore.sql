-- Restores the Lab definition live before 20261206120000 (read from Lab 2026-12-06).
create or replace function public.daily_missions_defs()
returns table(key text, label text, target integer, reward integer)
language sql immutable
as $$
  values
    ('rank3',   'Rank 3 albums today',        3, 2500),
    ('buy1',    'Buy a record',                1, 2000),
    ('game1',   'Play a minigame',             1, 1500),
    ('songs5',  'Rate 5 songs today',          5, 1500),
    ('lore1',   'Answer 5 Lore questions',     5, 1500),
    ('login1',  'Open the app',                1, 1000)
$$;
