# Announcements System Setup Guide

## Overview

This document provides complete setup instructions for the announcements (explore posts/stories) system with 24-hour auto-deletion.

## Architecture

### Database Schema

- **announcements** table: Stores announcement posts with 24-hour expiration
- **announcement_views** table: Tracks which users viewed which announcements
- **PostgreSQL functions**: Efficient geospatial queries and automatic cleanup
- **pg_cron**: Automated deletion of expired announcements every 5 minutes

### Service Layer

- TypeScript service functions with retry logic for network resilience
- Offline-first architecture with proper error handling
- Comprehensive logging for debugging

## Database Migration

The SQL migration file is located at:
```
/Users/kidheat/blipss/blipss/supabase/migrations/20251026000000_create_announcements_system.sql
```

### Migration Features

1. **Tables**:
   - `announcements`: Main table with location, video URL, visibility settings
   - `announcement_views`: View tracking with unique constraint

2. **Indexes**:
   - Location-based (PostGIS GIST index)
   - Expiration time
   - User ID
   - Visibility
   - Composite index for common queries

3. **Functions**:
   - `get_announcements_near_location`: Returns announcements within radius with visibility filtering
   - `get_user_active_announcements`: Gets active announcements for a specific user (story ring)
   - `delete_expired_announcements`: Cleanup function for cron job

4. **Triggers**:
   - Auto-update location geography from lat/lng
   - Auto-increment views_count when view is recorded

5. **RLS Policies**:
   - Users can view announcements based on visibility settings
   - Users can only insert/update/delete their own announcements
   - View tracking respects privacy

6. **Cron Job**:
   - Runs every 5 minutes
   - Automatically deletes announcements past 24-hour expiration
   - Uses `delete_expired_announcements()` function

## TypeScript Service API

### File Location
```
/Users/kidheat/blipss/blipss/lib/services/announcements.ts
```

### Available Functions

#### 1. Create Announcement
```typescript
await createAnnouncement({
  video_url: 'https://storage.supabase.co/...',
  thumbnail_url: 'https://storage.supabase.co/...',
  visibility: 'public', // or 'followers_only'
  latitude: 37.7749,
  longitude: -122.4194
});
```

#### 2. Get Announcements Near Location
```typescript
const announcements = await getAnnouncements(
  latitude,
  longitude,
  radiusMiles // default: 20 miles
);
```

Returns:
- Announcements within radius
- Filtered by visibility (public/followers_only)
- Excludes blocked users
- Includes user data (username, avatar, verified status)
- Includes `has_viewed` flag for UI

#### 3. Mark Announcement as Viewed
```typescript
const success = await markAnnouncementAsViewed(announcementId);
```

- Records view in `announcement_views` table
- Automatically increments `views_count` via trigger
- Idempotent (returns false if already viewed)

#### 4. Check if Viewed
```typescript
const viewed = await hasViewedAnnouncement(announcementId);
// Use for UI: grey ring if viewed, colored ring if not
```

#### 5. Get User Active Announcements (Story Ring)
```typescript
const userAnnouncements = await getUserActiveAnnouncements(userId);
// Returns all active announcements for a user
// Use to show story ring around avatar
```

#### 6. Delete Announcement
```typescript
const success = await deleteAnnouncement(announcementId);
// User can delete their own announcement before expiration
```

#### 7. Get Announcement Viewers
```typescript
const viewers = await getAnnouncementViewers(announcementId);
// Returns list of users who viewed the announcement
// Similar to Instagram's "Viewed by" feature
```

## Setup Instructions

### 1. Apply Database Migration

Run the migration file in your Supabase SQL Editor:

```bash
# Option 1: Using Supabase CLI
supabase db push

# Option 2: Manually in SQL Editor
# Copy contents of 20251026000000_create_announcements_system.sql
# Paste into Supabase SQL Editor and execute
```

### 2. Verify pg_cron is Enabled

Check if the cron job was created:

```sql
SELECT * FROM cron.job WHERE jobname = 'delete-expired-announcements';
```

Expected output:
```
jobname: delete-expired-announcements
schedule: */5 * * * *
command: SELECT delete_expired_announcements();
```

### 3. Test the System

#### A. Test Announcement Creation

```typescript
import { createAnnouncement } from '../lib/services/announcements';

const announcement = await createAnnouncement({
  video_url: 'https://example.com/video.mp4',
  thumbnail_url: 'https://example.com/thumbnail.jpg',
  visibility: 'public',
  latitude: 37.7749,
  longitude: -122.4194
});

console.log('Created:', announcement);
console.log('Expires at:', announcement.expires_at);
```

#### B. Test Fetching Announcements

```typescript
const announcements = await getAnnouncements(37.7749, -122.4194, 20);
console.log(`Found ${announcements.length} announcements`);
```

#### C. Test View Tracking

```typescript
const success = await markAnnouncementAsViewed(announcementId);
console.log('View recorded:', success);

const viewed = await hasViewedAnnouncement(announcementId);
console.log('Has viewed:', viewed);
```

#### D. Test Auto-Deletion (Manual Trigger)

```typescript
import { deleteExpiredAnnouncements } from '../lib/services/announcements';

const deletedCount = await deleteExpiredAnnouncements();
console.log(`Deleted ${deletedCount} expired announcements`);
```

### 4. Monitor Cron Job

View cron job execution logs:

```sql
-- Check recent cron job runs
SELECT * FROM cron.job_run_details
WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'delete-expired-announcements')
ORDER BY start_time DESC
LIMIT 10;
```

### 5. Storage Setup

Ensure you have a storage bucket for announcement videos:

```sql
-- Create storage bucket if not exists
INSERT INTO storage.buckets (id, name, public)
VALUES ('announcements', 'announcements', true)
ON CONFLICT (id) DO NOTHING;

-- Add storage policies
CREATE POLICY "Users can upload their own announcement videos"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'announcements'
  AND auth.uid()::text = (storage.foldername(name))[1]
);

CREATE POLICY "Announcement videos are publicly accessible"
ON storage.objects FOR SELECT
USING (bucket_id = 'announcements');

CREATE POLICY "Users can delete their own announcement videos"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'announcements'
  AND auth.uid()::text = (storage.foldername(name))[1]
);
```

## UI Integration Guide

### Story Ring Display

```typescript
// Check if user has active announcements
const announcements = await getUserActiveAnnouncements(userId);

if (announcements.length > 0) {
  // User has active story
  const allViewed = announcements.every(a => a.has_viewed);

  // UI styling
  const ringColor = allViewed ? 'grey' : 'gradient(blue, purple)';
  const borderWidth = 3;

  // Show story ring around avatar
}
```

### Explore Feed

```typescript
const [announcements, setAnnouncements] = useState([]);
const [loading, setLoading] = useState(true);

useEffect(() => {
  async function fetchAnnouncements() {
    const location = await getUserLocation();
    const data = await getAnnouncements(
      location.latitude,
      location.longitude,
      20 // 20 miles radius
    );
    setAnnouncements(data);
    setLoading(false);
  }

  fetchAnnouncements();
}, []);

// Render announcements
announcements.map(announcement => (
  <AnnouncementCard
    key={announcement.id}
    announcement={announcement}
    onView={() => markAnnouncementAsViewed(announcement.id)}
  />
));
```

### Video Player Integration

```typescript
function AnnouncementPlayer({ announcementId }) {
  const [hasViewed, setHasViewed] = useState(false);

  useEffect(() => {
    // Mark as viewed when user starts playing
    const markViewed = async () => {
      const success = await markAnnouncementAsViewed(announcementId);
      if (success) {
        setHasViewed(true);
      }
    };

    markViewed();
  }, [announcementId]);

  return <VideoPlayer />;
}
```

## Performance Optimization

### Indexes

The migration includes optimized indexes:

1. **Location index** (GIST): Fast spatial queries
2. **Expires_at index**: Quick filtering of active announcements
3. **Composite index**: Optimized for common query patterns
4. **Unique constraint**: Fast view tracking lookups

### Query Optimization

- Use the PostgreSQL functions (`get_announcements_near_location`) instead of client-side filtering
- Functions use SECURITY DEFINER for RLS bypass (performance)
- PostGIS spatial queries are highly optimized

### Caching Strategy

Consider implementing client-side caching:

```typescript
import AsyncStorage from '@react-native-async-storage/async-storage';

const CACHE_KEY = 'announcements_cache';
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

async function getCachedAnnouncements(location) {
  const cached = await AsyncStorage.getItem(CACHE_KEY);
  if (cached) {
    const { data, timestamp } = JSON.parse(cached);
    if (Date.now() - timestamp < CACHE_DURATION) {
      return data;
    }
  }

  // Fetch fresh data
  const announcements = await getAnnouncements(
    location.latitude,
    location.longitude
  );

  // Cache it
  await AsyncStorage.setItem(CACHE_KEY, JSON.stringify({
    data: announcements,
    timestamp: Date.now()
  }));

  return announcements;
}
```

## Troubleshooting

### Issue: Cron job not running

Check if pg_cron is enabled:
```sql
SELECT * FROM pg_extension WHERE extname = 'pg_cron';
```

If not enabled, contact Supabase support or enable via dashboard.

### Issue: Announcements not expiring

Manually trigger cleanup:
```typescript
const deleted = await deleteExpiredAnnouncements();
console.log(`Manually deleted ${deleted} announcements`);
```

Check cron job status:
```sql
SELECT * FROM cron.job_run_details
WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'delete-expired-announcements')
ORDER BY start_time DESC
LIMIT 1;
```

### Issue: Can't view followers-only announcements

Verify follow relationship:
```sql
SELECT * FROM followers
WHERE follower_id = 'your-user-id'
AND following_id = 'announcement-creator-id';
```

### Issue: Views not incrementing

Check trigger exists:
```sql
SELECT * FROM pg_trigger
WHERE tgname = 'trigger_increment_announcement_views';
```

Verify views_count updates:
```sql
SELECT id, views_count FROM announcements WHERE id = 'announcement-id';
SELECT COUNT(*) FROM announcement_views WHERE announcement_id = 'announcement-id';
```

## Monitoring & Analytics

### Query Examples

```sql
-- Count active announcements
SELECT COUNT(*) FROM announcements WHERE expires_at > NOW();

-- Most viewed announcements (last 24 hours)
SELECT a.id, u.username, a.views_count, a.created_at
FROM announcements a
JOIN users u ON u.id = a.user_id
WHERE a.created_at > NOW() - INTERVAL '24 hours'
ORDER BY a.views_count DESC
LIMIT 10;

-- User engagement (views per announcement)
SELECT
  u.username,
  COUNT(DISTINCT a.id) as announcement_count,
  SUM(a.views_count) as total_views,
  AVG(a.views_count) as avg_views_per_announcement
FROM announcements a
JOIN users u ON u.id = a.user_id
WHERE a.created_at > NOW() - INTERVAL '7 days'
GROUP BY u.username
ORDER BY total_views DESC;

-- View tracking over time
SELECT
  DATE_TRUNC('hour', viewed_at) as hour,
  COUNT(*) as views
FROM announcement_views
WHERE viewed_at > NOW() - INTERVAL '24 hours'
GROUP BY hour
ORDER BY hour;
```

## Security Considerations

1. **RLS Policies**: All tables have comprehensive RLS policies
2. **Visibility Controls**: Followers-only announcements respect follow relationships
3. **Blocked Users**: Automatically filtered from results
4. **SECURITY DEFINER**: Functions use SECURITY DEFINER for performance but are carefully written to prevent security issues

## Future Enhancements

1. **Push Notifications**: Notify followers when user posts announcement
2. **Analytics Dashboard**: Show views, engagement metrics
3. **Announcement Replies**: Allow users to reply to announcements
4. **Highlights**: Save favorite announcements beyond 24 hours
5. **Music Integration**: Add background music to announcements
6. **Filters & Effects**: Video filters and AR effects
7. **Story Mentions**: Tag other users in announcements

## Support

For issues or questions:
1. Check troubleshooting section above
2. Review database logs in Supabase dashboard
3. Check application logs for detailed error messages
4. Verify all migrations have been applied successfully

## License

This implementation is part of the Blipss application.
