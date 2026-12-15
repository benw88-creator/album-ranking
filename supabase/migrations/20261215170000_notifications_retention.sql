-- Applied to Lab 2026-12-15 with owner approval (history repaired). Not on prod.
-- privacy.html says notifications are deleted after 6 months. Prod had no notification retention (oldest row 185 days).
-- Same shape as vinall_retention_* (20261016120000). cron.schedule replaces a job of the
-- same name, so re-running is safe. Rollback: select cron.unschedule('vinall_retention_notifications');
select cron.schedule('vinall_retention_notifications', '29 3 * * *',
  $$delete from public.notifications where created_at < now() - interval '6 months'$$);
