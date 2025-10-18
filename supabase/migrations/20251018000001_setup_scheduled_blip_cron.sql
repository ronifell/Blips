-- Set up pg_cron job to process scheduled blips every minute
-- This calls the Supabase Edge Function that sends notifications when scheduled blips activate

-- Enable pg_cron extension (Supabase should have this enabled by default)
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Enable pg_net extension for HTTP requests
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Remove any existing cron job with this name (in case we're updating)
SELECT cron.unschedule('process-scheduled-blips-notifications')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'process-scheduled-blips-notifications'
);

-- Create cron job that runs every minute to process scheduled blips
-- This calls our Supabase Edge Function
SELECT cron.schedule(
  'process-scheduled-blips-notifications', -- job name
  '* * * * *', -- every minute
  $$
  SELECT
    net.http_post(
      url := 'https://obtsdsztblemlbvcrcdy.supabase.co/functions/v1/process-scheduled-blips',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
      ),
      body := '{}'::jsonb
    ) as request_id;
  $$
);

-- Note: Before this cron job will work, you need to:
-- 1. Deploy the Edge Function: supabase functions deploy process-scheduled-blips
-- 2. Set the service_role_key in database settings (this is typically already configured in Supabase)

COMMENT ON EXTENSION pg_cron IS 'Job scheduler for PostgreSQL - used to process scheduled blips every minute';
