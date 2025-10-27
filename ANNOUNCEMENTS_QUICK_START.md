# Announcements System - Quick Start Guide

## 🚀 Get Started in 3 Steps

### Step 1: Apply Database Migration
```bash
# Navigate to Supabase SQL Editor
# Copy contents of: /Users/kidheat/blipss/blipss/supabase/migrations/20251026000000_create_announcements_system.sql
# Execute in SQL Editor
```

### Step 2: Verify Cron Job
```sql
-- Run this to verify auto-deletion is set up
SELECT * FROM cron.job WHERE jobname = 'delete-expired-announcements';
```

### Step 3: Use the API
```typescript
import { createAnnouncement, getAnnouncements } from './lib/services/announcements';

// Create announcement
const announcement = await createAnnouncement({
  video_url: 'https://...',
  thumbnail_url: 'https://...',
  visibility: 'public',
  latitude: 37.7749,
  longitude: -122.4194
});

// Get nearby announcements
const announcements = await getAnnouncements(37.7749, -122.4194, 20);
```

## 📁 File Locations

| File | Path | Size |
|------|------|------|
| Migration SQL | `/Users/kidheat/blipss/blipss/supabase/migrations/20251026000000_create_announcements_system.sql` | 16KB |
| Type Definitions | `/Users/kidheat/blipss/blipss/types/announcement.ts` | 7.3KB |
| Setup Guide | `/Users/kidheat/blipss/blipss/ANNOUNCEMENTS_SETUP.md` | 12KB |
| Implementation Summary | `/Users/kidheat/blipss/blipss/ANNOUNCEMENTS_IMPLEMENTATION_SUMMARY.md` | 17KB |

## 🔑 Key Features

- ✅ **24-hour auto-deletion** via cron job (runs every 5 minutes)
- ✅ **Location-based discovery** (20-mile radius, customizable)
- ✅ **View tracking** with unique constraint
- ✅ **Visibility controls** (public/followers_only)
- ✅ **Story ring support** (check if user has active announcements)
- ✅ **Offline-first** with retry logic
- ✅ **Type-safe** TypeScript definitions

## 🗄️ Database Schema

### announcements Table
```
id                UUID (PK)
user_id           UUID (FK → users)
video_url         TEXT
thumbnail_url     TEXT (nullable)
visibility        ENUM ('public', 'followers_only')
latitude          DOUBLE PRECISION
longitude         DOUBLE PRECISION
location          GEOGRAPHY (auto-generated)
views_count       INTEGER (auto-incremented)
created_at        TIMESTAMP
expires_at        TIMESTAMP (defaults to created_at + 24h)
```

### announcement_views Table
```
id                UUID (PK)
announcement_id   UUID (FK → announcements)
viewer_id         UUID (FK → users)
viewed_at         TIMESTAMP
UNIQUE (announcement_id, viewer_id)
```

## 🔧 API Functions

### Core Functions
```typescript
// Create announcement (expires in 24 hours)
createAnnouncement(input: CreateAnnouncementInput): Promise<Announcement | null>

// Get announcements near location (default 20 miles)
getAnnouncements(latitude, longitude, radiusMiles?): Promise<AnnouncementWithUser[]>

// Mark announcement as viewed
markAnnouncementAsViewed(announcementId: string): Promise<boolean>

// Check if user viewed announcement
hasViewedAnnouncement(announcementId: string): Promise<boolean>

// Get user's active announcements (for story ring)
getUserActiveAnnouncements(userId: string): Promise<AnnouncementWithViewStatus[]>

// Delete announcement
deleteAnnouncement(announcementId: string): Promise<boolean>

// Get viewers list
getAnnouncementViewers(announcementId: string): Promise<AnnouncementViewer[]>

// Manual cleanup (testing only)
deleteExpiredAnnouncements(): Promise<number>
```

## 🎨 UI Integration Examples

### Story Ring Display
```typescript
const announcements = await getUserActiveAnnouncements(userId);
const hasStory = announcements.length > 0;
const allViewed = announcements.every(a => a.has_viewed);
const ringColor = allViewed ? '#888' : 'linear-gradient(45deg, #405DE6, #E1306C)';
```

### Explore Feed
```typescript
const location = await getUserLocation();
const announcements = await getAnnouncements(
  location.latitude,
  location.longitude,
  20 // miles
);
```

### View Tracking
```typescript
// When user starts watching video
await markAnnouncementAsViewed(announcementId);
```

## 🔍 Monitoring Queries

### Check Active Announcements
```sql
SELECT COUNT(*) FROM announcements WHERE expires_at > NOW();
```

### Check Cron Job Status
```sql
SELECT * FROM cron.job_run_details
WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'delete-expired-announcements')
ORDER BY start_time DESC LIMIT 5;
```

### Most Viewed Announcements
```sql
SELECT a.id, u.username, a.views_count, a.created_at
FROM announcements a
JOIN users u ON u.id = a.user_id
WHERE a.created_at > NOW() - INTERVAL '24 hours'
ORDER BY a.views_count DESC
LIMIT 10;
```

## 🐛 Troubleshooting

### Cron job not running?
```sql
-- Check if pg_cron extension is enabled
SELECT * FROM pg_extension WHERE extname = 'pg_cron';

-- Manually trigger cleanup
SELECT delete_expired_announcements();
```

### Views not incrementing?
```sql
-- Check if trigger exists
SELECT * FROM pg_trigger WHERE tgname = 'trigger_increment_announcement_views';

-- Check actual vs counted views
SELECT a.id, a.views_count, COUNT(av.id) as actual_views
FROM announcements a
LEFT JOIN announcement_views av ON av.announcement_id = a.id
GROUP BY a.id, a.views_count
HAVING a.views_count != COUNT(av.id);
```

### Can't see followers-only announcements?
```sql
-- Check if follow relationship exists
SELECT * FROM followers
WHERE follower_id = 'your-user-id'
AND following_id = 'creator-user-id';
```

## 📊 Performance Benchmarks

| Operation | Expected Time | Notes |
|-----------|---------------|-------|
| Create announcement | < 100ms | With retry logic |
| Get announcements (location query) | < 50ms | PostGIS optimized |
| Mark as viewed | < 10ms | Trigger increments count |
| Check if viewed | < 5ms | Indexed unique constraint |
| Story ring check | < 20ms | Per user |
| Cleanup (cron) | < 100ms | Per batch |

## 🔐 Security Features

- ✅ Row Level Security (RLS) on all tables
- ✅ Visibility controls (public/followers_only)
- ✅ Automatic blocked user filtering
- ✅ Authentication required for writes
- ✅ CASCADE deletion prevents orphans
- ✅ Input validation in service layer

## 📚 Additional Documentation

- **Full Setup Guide**: `ANNOUNCEMENTS_SETUP.md` (12KB)
- **Implementation Details**: `ANNOUNCEMENTS_IMPLEMENTATION_SUMMARY.md` (17KB)
- **Type Definitions**: `types/announcement.ts` (7.3KB)
- **Migration SQL**: `supabase/migrations/20251026000000_create_announcements_system.sql` (16KB)

## 💡 Tips

1. **Testing**: Use `deleteExpiredAnnouncements()` to manually trigger cleanup
2. **Caching**: Implement 5-minute cache for location queries
3. **Monitoring**: Set up alerts for failed cron job runs
4. **Storage**: Create separate bucket for announcement videos
5. **Analytics**: Track view patterns with `announcement_views` table

## 🎯 Next Steps

1. Apply the migration
2. Verify cron job is running
3. Test announcement creation
4. Implement UI components
5. Set up push notifications (optional)
6. Add analytics dashboard (optional)

## 🆘 Need Help?

1. Check `ANNOUNCEMENTS_SETUP.md` for detailed troubleshooting
2. Review database logs in Supabase dashboard
3. Check application logs for detailed errors
4. Verify all migrations applied successfully

---

**Ready to get started?** Just apply the migration and start using the API!
