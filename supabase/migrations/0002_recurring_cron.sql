-- HarnBill Recurring Bills Cron Migration
-- Schedules daily execution at 02:00 UTC (09:00 UTC+7 Bangkok time)
-- invoking the `generate-recurring-bills` Supabase Edge Function via pg_net.
--
-- Prerequisite (Supabase Vault secrets):
--   SELECT vault.create_secret('https://<project-ref>.supabase.co', 'supabase_url');
--   SELECT vault.create_secret('<service-role-key>', 'service_role_key');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Remove existing schedule if re-running migration
DO $$
DECLARE
  v_job_id bigint;
BEGIN
  SELECT jobid INTO v_job_id
  FROM cron.job
  WHERE jobname = 'generate-recurring-bills-daily';

  IF v_job_id IS NOT NULL THEN
    PERFORM cron.unschedule(v_job_id);
  END IF;
END;
$$;

-- Schedule daily at 02:00 UTC (09:00 UTC+7)
SELECT cron.schedule(
  'generate-recurring-bills-daily',
  '0 2 * * *',
  $$
  SELECT net.http_post(
    url := (
      SELECT decrypted_secret
      FROM vault.decrypted_secrets
      WHERE name = 'supabase_url'
      LIMIT 1
    ) || '/functions/v1/generate-recurring-bills',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (
        SELECT decrypted_secret
        FROM vault.decrypted_secrets
        WHERE name = 'service_role_key'
        LIMIT 1
      )
    ),
    body := jsonb_build_object(
      'triggered_at', now(),
      'source', 'pg_cron'
    )
  ) AS request_id;
  $$
);
