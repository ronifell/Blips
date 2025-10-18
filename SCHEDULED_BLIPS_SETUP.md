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

### Step-by-Step Setup (Recommended)

1. **Get your service role key** from Supabase Dashboard:
   - Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/settings/api
   - Copy the **service_role (secret)** key

2. **Update the migration file**:
   - Open: `supabase/migrations/20251018000003_fix_cron_service_role.sql`
   - Replace `YOUR_SERVICE_ROLE_KEY_HERE` with your actual service role key

3. **Run the migration** in Supabase SQL Editor:
   - Go to: https://app.supabase.com/project/obtsdsztblemlbvcrcdy/sql/new
   - Copy the contents of the migration file
   - Execute it

That's it! The cron job will now have the correct authentication to call the edge function.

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

1. **Check the cron job exists**:
   ```sql
   SELECT jobname, schedule, command FROM cron.job
   WHERE jobname = 'process-scheduled-blips-notifications';
   ```
   Should show the job with your service role key in the Authorization header

2. **Check cron job execution history**:
   ```sql
   SELECT status, return_message, start_time, end_time
   FROM cron.job_run_details
   WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'process-scheduled-blips-notifications')
   ORDER BY runid DESC
   LIMIT 5;
   ```
   Look for any error messages in `return_message`

3. **Test end-to-end**:
   - Make sure you're friends with someone (not just following)
   - Both users need to be within 5 miles and have recent location data
   - Schedule a blip
   - Wait for activation time
   - Check if your friend receives a notification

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
