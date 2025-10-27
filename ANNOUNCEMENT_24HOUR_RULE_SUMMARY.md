# 24-Hour Announcement Rule - Quick Reference

## What Changed

Users can now only post **ONE active announcement per 24-hour period**. The rule is enforced at both the service layer (client) and database layer (server).

---

## New Functions

### 1. Check if User Can Post
```typescript
import { canUserPostAnnouncement } from '@/lib/services/announcements';

const result = await canUserPostAnnouncement(userId);
if (result.success) {
  // User can post
} else {
  // User has active announcement
  console.log(result.message); // User-friendly message
  console.log(result.timeRemainingSeconds); // Time until can post
  console.log(result.activeAnnouncementId); // ID of existing announcement
}
```

### 2. Get Active Announcement
```typescript
import { getUserActiveAnnouncement } from '@/lib/services/announcements';

const announcement = await getUserActiveAnnouncement(userId);
if (announcement) {
  // User has active announcement
  console.log(announcement.id);
  console.log(announcement.created_at);
  console.log(announcement.expires_at);
}
```

### 3. Create Announcement (with validation)
```typescript
import { createAnnouncement } from '@/lib/services/announcements';

const result = await createAnnouncement({
  video_url: 'https://...',
  thumbnail_url: 'https://...',
  latitude: 40.7128,
  longitude: -74.0060,
  visibility: 'public',
});

if (result.success) {
  // Announcement created
  console.log(result.data);
} else {
  // Handle error
  if (result.error === 'active_announcement_exists') {
    alert(result.message); // Shows time remaining
  }
}
```

---

## New Error Type

```typescript
export type AnnouncementError =
  | 'active_announcement_exists'  // NEW: User has active announcement
  | 'validation_error'            // NEW: Input validation failed
  | 'not_found'
  | 'expired'
  | 'unauthorized'
  | 'invalid_location'
  | 'network_error'
  | 'storage_error';
```

---

## Error Response Format

When user has an active announcement:
```typescript
{
  success: false,
  error: 'active_announcement_exists',
  message: 'You already have an active announcement. Please wait 5h 23m or delete your current announcement to post a new one.',
  timeRemainingSeconds: 19380,
  activeAnnouncementId: 'abc-123-def-456'
}
```

---

## Typical User Flow

```typescript
// 1. Check if user can post
const canPost = await canUserPostAnnouncement(userId);

if (!canPost.success) {
  // 2. Show option to delete active announcement
  const confirmDelete = confirm('Delete active announcement and create new one?');

  if (confirmDelete) {
    // 3. Delete active announcement
    await deleteAnnouncement(canPost.activeAnnouncementId);

    // 4. Create new announcement
    const result = await createAnnouncement(input);
  }
} else {
  // 5. Create announcement directly
  const result = await createAnnouncement(input);
}
```

---

## Files Modified

1. **Types**: `/Users/kidheat/blipss/blipss/types/announcement.ts`
   - Added error types and result fields

2. **Service**: `/Users/kidheat/blipss/blipss/lib/services/announcements.ts`
   - Added 3 new functions

3. **Database**: `/Users/kidheat/blipss/blipss/supabase/migrations/20251027000000_enforce_one_active_announcement_per_user.sql`
   - Added trigger and constraint

---

## How to Apply Database Migration

```bash
# Using Supabase CLI
supabase db push

# Or manually in Supabase Dashboard:
# SQL Editor -> New Query -> Paste migration file -> Run
```

---

## Key Rules

1. **One announcement per 24 hours**: Users can only have 1 active public announcement
2. **Rolling window**: 24 hours from creation time (not fixed midnight)
3. **Public only**: Rule only applies to public blips (announcements)
4. **Delete to reset**: Deleting active announcement allows immediate new post
5. **Automatic expiration**: Announcements expire after 24 hours

---

## Testing Checklist

- [ ] Create first announcement (should succeed)
- [ ] Try to create second announcement immediately (should fail)
- [ ] Check error message shows time remaining
- [ ] Delete first announcement (should succeed)
- [ ] Create new announcement after delete (should succeed)
- [ ] Create friends_only blip (should succeed - not an announcement)
- [ ] Verify database trigger prevents duplicate announcements

---

## Common Patterns

### Show Time Remaining
```typescript
import { getTimeRemaining, formatTimeRemaining } from '@/types/announcement';

const announcement = await getUserActiveAnnouncement(userId);
if (announcement) {
  const timeLeft = formatTimeRemaining(announcement); // "5h 23m left"
  console.log(timeLeft);
}
```

### Check Before Recording
```typescript
async function startRecording() {
  const canPost = await canUserPostAnnouncement(userId);

  if (!canPost.success) {
    Alert.alert(
      'Active Announcement',
      canPost.message,
      [
        { text: 'Cancel' },
        { text: 'Delete & Create New', onPress: handleDeleteAndCreate }
      ]
    );
    return;
  }

  // Continue with recording
}
```

### Validate Before Upload
```typescript
async function uploadAnnouncement(videoUrl: string) {
  const result = await createAnnouncement({
    video_url: videoUrl,
    latitude: currentLat,
    longitude: currentLng,
    visibility: 'public',
  });

  if (result.success) {
    navigation.navigate('AnnouncementFeed');
  } else {
    showError(result.message);
  }
}
```

---

## Documentation

- **Full Guide**: `/Users/kidheat/blipss/blipss/ANNOUNCEMENT_24HOUR_RULE_IMPLEMENTATION.md`
- **This Summary**: `/Users/kidheat/blipss/blipss/ANNOUNCEMENT_24HOUR_RULE_SUMMARY.md`

---

## Support

For questions or issues, refer to the troubleshooting section in the full implementation guide.
