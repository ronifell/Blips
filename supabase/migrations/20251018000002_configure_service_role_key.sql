-- Configure service_role_key for pg_cron to authenticate edge function calls
--
-- IMPORTANT: You need to replace 'YOUR_SERVICE_ROLE_KEY_HERE' with your actual service role key
-- You can find this in Supabase Dashboard: Settings > API > service_role (secret)
--
-- To apply this migration:
-- 1. Get your service role key from Supabase Dashboard
-- 2. Replace YOUR_SERVICE_ROLE_KEY_HERE below with your actual key
-- 3. Run this migration via Supabase Dashboard or psql

-- Set the service_role_key as a database setting
-- This allows pg_cron jobs to access it securely
ALTER DATABASE postgres SET app.settings.service_role_key = 'YOUR_SERVICE_ROLE_KEY_HERE';

-- Note: After setting this, you may need to reload your database connection
-- or run: SELECT pg_reload_conf();
