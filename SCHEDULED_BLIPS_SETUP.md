# Scheduled Blip Notifications Setup

## Issue Found

When investigating why scheduled blip notifications weren't sending, I discovered that the **service_role_key is not configured** in the database. This prevents the pg_cron job from authenticating when it calls the edge function.

## What's Already Working ✅

1. **pg_cron job is configured** - Running every minute to check for activated scheduled blips
2. **Edge function exists** - `process-scheduled-blips` is implemented correctly
3. **Users have push tokens and location data** - Both users in the test have valid push tokens and recent location updates

## What Needs to Be Fixed 🔧

The database setting `app.settings.service_role_key` is not configured, which causes the pg_cron job to fail when trying to authenticate to the edge function.

## How Scheduled Blip Notifications Work

1. User schedules a blip with a future activation time
2. Every minute, pg_cron job calls the `process-scheduled-blips` edge function
3. Edge function finds blips where `scheduled_at <= NOW()` and `activation_notified = false`
4. For each activated blip, it finds friends within 5 miles who have recent location data (< 4 hours)
5. Sends push notifications to those friends
6. Marks the blip as `activation_notified = true`

## Setup Instructions

### Option 1: Run the Setup Script (Recommended)

1. Get your service role key from Supabase Dashboard:
   - Go to Settings > API
   - Copy the **service_role (secret)** key

2. Run the setup script:
   ```bash
   node setup-scheduled-blips.js YOUR_SERVICE_ROLE_KEY
   ```

### Option 2: Manual Setup via Supabase Dashboard

1. Get your service role key from Supabase Dashboard (Settings > API > service_role)

2. Go to Supabase Dashboard > SQL Editor

3. Run this SQL command:
   ```sql
   ALTER DATABASE postgres SET app.settings.service_role_key = 'YOUR_SERVICE_ROLE_KEY';
   ```

4. Reload the database configuration:
   ```sql
   SELECT pg_reload_conf();
   ```

### Option 3: Run Migration via psql

1. Edit the migration file: `supabase/migrations/20251018000002_configure_service_role_key.sql`
2. Replace `YOUR_SERVICE_ROLE_KEY_HERE` with your actual service role key
3. Run via psql or apply through Supabase Dashboard

## Requirements for Notifications to Send

For a friend to receive a notification when a scheduled blip activates:

1. ✅ **Must be friends** with the blip creator (friendship status = 'accepted')
2. ✅ **Within 5 miles** of the blip location
3. ✅ **Has a valid push token** stored in their user record
4. ✅ **Recent location data** - `last_location_update` within the last 4 hours
5. ✅ **Edge function must be deployed** - `process-scheduled-blips` must be deployed to Supabase
6. ✅ **service_role_key configured** - Database setting must be set (this is what's missing!)

## Verifying the Setup

After configuration, you can verify everything is working:

1. Check the database setting:
   ```sql
   SELECT current_setting('app.settings.service_role_key', true);
   ```
   Should return your service role key (first few characters)

2. Check the cron job:
   ```sql
   SELECT * FROM cron.job WHERE jobname = 'process-scheduled-blips-notifications';
   ```

3. Check cron job execution history:
   ```sql
   SELECT * FROM cron.job_run_details
   WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'process-scheduled-blips-notifications')
   ORDER BY runid DESC
   LIMIT 5;
   ```

4. Test by scheduling a blip and checking if friends receive notifications when it activates

## Testing Checklist

- [ ] Get service role key from Supabase Dashboard
- [ ] Configure service_role_key in database
- [ ] Ensure users are friends (not just following)
- [ ] Verify both users have push tokens
- [ ] Verify both users have recent location updates
- [ ] Schedule a blip
- [ ] Wait for activation time
- [ ] Check if friend receives notification

## Database Queries for Debugging

Check scheduled blips:
```sql
SELECT id, title, user_id, scheduled_at, activation_notified, created_at
FROM blips
WHERE is_scheduled = true
ORDER BY scheduled_at DESC
LIMIT 10;
```

Check friendship status:
```sql
SELECT * FROM friendships
WHERE (user_id = 'USER_1_ID' AND friend_id = 'USER_2_ID')
   OR (user_id = 'USER_2_ID' AND friend_id = 'USER_1_ID');
```

Check push tokens and location:
```sql
SELECT id, username, push_token, last_known_lat, last_known_lon, last_location_update
FROM users
WHERE push_token IS NOT NULL
  AND last_location_update > NOW() - INTERVAL '4 hours';
```
