-- Fix the pg_cron job to use embedded service_role_key
-- This updates the existing cron job to include the service role key directly
-- since we cannot use current_setting in Supabase's managed PostgreSQL

-- IMPORTANT: Replace YOUR_SERVICE_ROLE_KEY_HERE with your actual service role key
-- Get it from: Supabase Dashboard > Settings > API > service_role (secret)

-- First, remove the existing cron job
SELECT cron.unschedule('process-scheduled-blips-notifications')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'process-scheduled-blips-notifications'
);

-- Recreate the cron job with the service role key embedded
-- NOTE: Replace YOUR_SERVICE_ROLE_KEY_HERE below with your actual key
SELECT cron.schedule(
  'process-scheduled-blips-notifications',
  '* * * * *', -- every minute
  $$
  SELECT
    net.http_post(
      url := 'https://obtsdsztblemlbvcrcdy.supabase.co/functions/v1/process-scheduled-blips',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer YOUR_SERVICE_ROLE_KEY_HERE'
      ),
      body := '{}'::jsonb
    ) as request_id;
  $$
);
