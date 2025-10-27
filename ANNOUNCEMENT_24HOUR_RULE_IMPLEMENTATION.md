# 24-Hour Announcement Posting Rule - Implementation Guide

## Overview

This implementation enforces a strict rule: **users can only have ONE active announcement at a time within a 24-hour period**. The rule is enforced at both the **service layer** (client-side) and **database layer** (server-side) for maximum reliability.

## Key Features

1. **Dual-layer enforcement**: Client-side validation + database constraint
2. **User-friendly error messages**: Clear feedback with time remaining
3. **Delete to reset**: Users can delete their active announcement to post a new one immediately
4. **Automatic expiration**: Announcements expire after 24 hours
5. **Type-safe**: Full TypeScript support with proper error types

---

## Files Modified

### 1. `/Users/kidheat/blipss/blipss/types/announcement.ts`

**Added new error types:**
```typescript
export type AnnouncementError =
  | 'not_found'
  | 'expired'
  | 'unauthorized'
  | 'invalid_location'
  | 'network_error'
  | 'storage_error'
  | 'active_announcement_exists'  // NEW
  | 'validation_error';            // NEW
```

**Extended result type:**
```typescript
export interface AnnouncementResult<T> {
  success: boolean;
  data?: T;
  error?: AnnouncementError;
  message?: string;
  timeRemainingSeconds?: number;    // NEW: Time until user can post again
  activeAnnouncementId?: string;    // NEW: ID of existing active announcement
}
```

### 2. `/Users/kidheat/blipss/blipss/lib/services/announcements.ts`

**Added 3 new functions:**

#### a) `getUserActiveAnnouncement(userId: string)`
```typescript
/**
 * Get user's active announcement (within last 24 hours)
 * Returns the most recent active announcement for the user, or null if none exists
 */
export async function getUserActiveAnnouncement(userId: string): Promise<BaseAnnouncement | null>
```

#### b) `canUserPostAnnouncement(userId: string)`
```typescript
/**
 * Check if a user can post a new announcement
 * A user can only have ONE active announcement within a 24-hour period
 */
export async function canUserPostAnnouncement(userId: string): Promise<AnnouncementResult<boolean>>
```

#### c) `createAnnouncement(input: CreateAnnouncementInput)`
```typescript
/**
 * Create a new announcement (public blip)
 * Enforces the 24-hour rule: users can only have ONE active announcement at a time
 */
export async function createAnnouncement(
  input: CreateAnnouncementInput
): Promise<AnnouncementResult<BaseAnnouncement>>
```

### 3. `/Users/kidheat/blipss/blipss/supabase/migrations/20251027000000_enforce_one_active_announcement_per_user.sql`

**Database-level enforcement including:**
- Trigger function that validates before INSERT
- Partial unique index for performance
- Helper function to get active announcement info
- Detailed error messages with time remaining

---

## Usage Examples

### Example 1: Check if User Can Post

```typescript
import { canUserPostAnnouncement } from '@/lib/services/announcements';

async function checkIfCanPost() {
  const userId = 'current-user-id';
  const result = await canUserPostAnnouncement(userId);

  if (result.success) {
    console.log('User can post a new announcement!');
    // Show "Create Announcement" button
  } else {
    console.log('User cannot post:', result.message);
    console.log('Time remaining:', result.timeRemainingSeconds, 'seconds');
    console.log('Active announcement ID:', result.activeAnnouncementId);

    // Show error message to user:
    // "You already have an active announcement. Please wait 5h 23m or delete your current announcement to post a new one."
  }
}
```

### Example 2: Create a New Announcement

```typescript
import { createAnnouncement } from '@/lib/services/announcements';
import { CreateAnnouncementInput } from '@/types/announcement';

async function postAnnouncement() {
  const input: CreateAnnouncementInput = {
    video_url: 'https://storage.supabase.co/...',
    thumbnail_url: 'https://storage.supabase.co/...',
    latitude: 40.7128,
    longitude: -74.0060,
    visibility: 'public',
  };

  const result = await createAnnouncement(input);

  if (result.success) {
    console.log('Announcement created!', result.data);
    // Navigate to announcement feed
  } else {
    // Handle different error types
    switch (result.error) {
      case 'active_announcement_exists':
        // Show dialog: "You have an active announcement. Delete it or wait X time"
        alert(result.message);
        console.log('Active announcement ID:', result.activeAnnouncementId);
        console.log('Time remaining:', result.timeRemainingSeconds);
        break;

      case 'validation_error':
        alert('Invalid input: ' + result.message);
        break;

      case 'unauthorized':
        // Redirect to login
        break;

      default:
        alert('An error occurred: ' + result.message);
    }
  }
}
```

### Example 3: Get User's Active Announcement

```typescript
import { getUserActiveAnnouncement } from '@/lib/services/announcements';
import { getTimeRemaining, formatTimeRemaining } from '@/types/announcement';

async function showActiveAnnouncement() {
  const userId = 'current-user-id';
  const announcement = await getUserActiveAnnouncement(userId);

  if (announcement) {
    const timeRemaining = getTimeRemaining(announcement);
    const formattedTime = formatTimeRemaining(announcement);

    console.log('Active announcement:', announcement.id);
    console.log('Expires in:', formattedTime); // "23h 45m left"
    console.log('Time remaining (seconds):', timeRemaining.totalSeconds);

    // Show banner: "You have an active announcement (expires in 23h 45m)"
    // with "View" and "Delete" buttons
  } else {
    console.log('No active announcement');
    // Show "Create Announcement" button
  }
}
```

### Example 4: Delete to Reset Timer

```typescript
import { deleteAnnouncement, canUserPostAnnouncement } from '@/lib/services/announcements';

async function deleteAndCreateNew() {
  const userId = 'current-user-id';

  // Check current status
  const checkResult = await canUserPostAnnouncement(userId);

  if (!checkResult.success && checkResult.activeAnnouncementId) {
    // User has an active announcement, ask if they want to delete it
    const confirmDelete = confirm(
      'You have an active announcement. Delete it to post a new one?'
    );

    if (confirmDelete) {
      try {
        // Delete the existing announcement
        await deleteAnnouncement(checkResult.activeAnnouncementId);
        console.log('Deleted active announcement');

        // Now create a new one
        const newAnnouncement = await createAnnouncement({
          video_url: '...',
          latitude: 40.7128,
          longitude: -74.0060,
          visibility: 'public',
        });

        if (newAnnouncement.success) {
          console.log('New announcement created!');
        }
      } catch (error) {
        console.error('Error:', error);
      }
    }
  }
}
```

### Example 5: Handle Database Error

The database constraint will also prevent duplicate announcements as a fallback:

```typescript
import { createAnnouncement } from '@/lib/services/announcements';

async function attemptCreate() {
  const result = await createAnnouncement({
    video_url: 'https://storage.supabase.co/...',
    latitude: 40.7128,
    longitude: -74.0060,
    visibility: 'public',
  });

  if (!result.success) {
    if (result.error === 'active_announcement_exists') {
      // This could be caught by either:
      // 1. Client-side validation (canUserPostAnnouncement)
      // 2. Database trigger (as a safety net)

      console.log('Caught by validation layer');
      console.log('Message:', result.message);
      console.log('Time remaining:', result.timeRemainingSeconds);
      console.log('Existing ID:', result.activeAnnouncementId);
    }
  }
}
```

---

## Error Handling

### Client-Side Error Response

When `canUserPostAnnouncement` or `createAnnouncement` detects an active announcement:

```typescript
{
  success: false,
  data: false,
  error: 'active_announcement_exists',
  message: 'You already have an active announcement. Please wait 5h 23m or delete your current announcement to post a new one.',
  timeRemainingSeconds: 19380,
  activeAnnouncementId: 'abc-123-def-456'
}
```

### Database-Level Error

If the client-side check is bypassed (race condition, etc.), the database trigger will throw:

```sql
ERROR: ACTIVE_ANNOUNCEMENT_EXISTS: You already have an active announcement.
       Please wait 5 hours or delete your current announcement (ID: abc-123-def-456) to post a new one.
HINT:  Delete your current announcement or wait for it to expire
```

---

## UI Implementation Guide

### Recommended User Flow

1. **Before Recording**:
   ```typescript
   const canPost = await canUserPostAnnouncement(userId);
   if (!canPost.success) {
     // Show banner: "You have an active announcement"
     // Options: "View Active" | "Delete & Create New"
   }
   ```

2. **During Recording**:
   - Allow user to record video
   - Before upload, check again (in case time has passed)

3. **Before Upload**:
   ```typescript
   const result = await createAnnouncement(input);
   if (!result.success) {
     // Show error dialog with options
   }
   ```

4. **After Upload**:
   - Show success message
   - Navigate to announcement feed
   - Display expiration timer

### Sample UI Component (React Native)

```typescript
import React, { useState, useEffect } from 'react';
import { View, Text, Button, Alert } from 'react-native';
import {
  canUserPostAnnouncement,
  getUserActiveAnnouncement,
  deleteAnnouncement
} from '@/lib/services/announcements';
import { formatTimeRemaining } from '@/types/announcement';

export function AnnouncementCreationScreen() {
  const [canPost, setCanPost] = useState(false);
  const [activeAnnouncement, setActiveAnnouncement] = useState(null);
  const [timeRemaining, setTimeRemaining] = useState('');

  useEffect(() => {
    checkStatus();
    const interval = setInterval(checkStatus, 60000); // Update every minute
    return () => clearInterval(interval);
  }, []);

  async function checkStatus() {
    const result = await canUserPostAnnouncement(userId);
    setCanPost(result.success);

    if (!result.success) {
      const announcement = await getUserActiveAnnouncement(userId);
      if (announcement) {
        setActiveAnnouncement(announcement);
        setTimeRemaining(formatTimeRemaining(announcement));
      }
    }
  }

  async function handleDeleteAndCreate() {
    Alert.alert(
      'Delete Active Announcement?',
      'This will delete your current announcement and allow you to post a new one.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete & Create New',
          style: 'destructive',
          onPress: async () => {
            await deleteAnnouncement(activeAnnouncement.id);
            await checkStatus();
            // Navigate to recording screen
          },
        },
      ]
    );
  }

  if (!canPost) {
    return (
      <View>
        <Text>You have an active announcement</Text>
        <Text>Expires in: {timeRemaining}</Text>
        <Button title="View Active" onPress={() => {/* navigate */}} />
        <Button title="Delete & Create New" onPress={handleDeleteAndCreate} />
      </View>
    );
  }

  return (
    <View>
      <Button title="Create Announcement" onPress={() => {/* record video */}} />
    </View>
  );
}
```

---

## Database Migration

To apply the database constraints, run:

```bash
# If using Supabase CLI
supabase db push

# Or apply the migration file directly in Supabase Dashboard:
# SQL Editor -> New Query -> Paste contents of migration file -> Run
```

The migration includes:
- Trigger function to validate before INSERT
- Trigger on `blips` table
- Partial unique index for performance
- Helper function `get_user_active_announcement_info()`

---

## Testing

### Manual Testing Checklist

1. **Create first announcement**: Should succeed
2. **Try to create second announcement immediately**: Should fail with clear error
3. **Delete first announcement**: Should succeed
4. **Create new announcement after delete**: Should succeed
5. **Wait 24 hours**: Should allow new announcement without deleting
6. **Create non-public blip** (friends_only, private): Should succeed (rule doesn't apply)

### Unit Test Example

```typescript
import {
  createAnnouncement,
  canUserPostAnnouncement,
  deleteAnnouncement
} from '@/lib/services/announcements';

describe('24-hour announcement rule', () => {
  it('should allow first announcement', async () => {
    const result = await createAnnouncement({
      video_url: 'https://test.com/video.mp4',
      latitude: 40.7128,
      longitude: -74.0060,
      visibility: 'public',
    });

    expect(result.success).toBe(true);
    expect(result.data).toBeDefined();
  });

  it('should prevent second announcement within 24 hours', async () => {
    // Assuming first announcement was just created
    const result = await createAnnouncement({
      video_url: 'https://test.com/video2.mp4',
      latitude: 40.7128,
      longitude: -74.0060,
      visibility: 'public',
    });

    expect(result.success).toBe(false);
    expect(result.error).toBe('active_announcement_exists');
    expect(result.timeRemainingSeconds).toBeGreaterThan(0);
    expect(result.activeAnnouncementId).toBeDefined();
  });

  it('should allow new announcement after delete', async () => {
    const checkResult = await canUserPostAnnouncement(userId);

    if (!checkResult.success && checkResult.activeAnnouncementId) {
      await deleteAnnouncement(checkResult.activeAnnouncementId);

      const createResult = await createAnnouncement({
        video_url: 'https://test.com/video3.mp4',
        latitude: 40.7128,
        longitude: -74.0060,
        visibility: 'public',
      });

      expect(createResult.success).toBe(true);
    }
  });
});
```

---

## Architecture Decisions

### Why Dual-Layer Enforcement?

1. **Client-Side (Service Layer)**:
   - Provides immediate feedback
   - Better UX with detailed error messages
   - Calculates time remaining for user display
   - Reduces unnecessary API calls

2. **Database-Side (Trigger + Constraint)**:
   - Prevents race conditions
   - Security: Can't bypass with API manipulation
   - Ensures data integrity
   - Catches edge cases (concurrent requests, etc.)

### Why 24 Hours from Creation (not fixed midnight)?

- Rolling 24-hour window is more intuitive
- User posts at 3pm Monday → can post again at 3pm Tuesday
- Avoids confusion with timezones
- Simpler to implement and understand

### Why Public Blips Only?

- Announcements are specifically public content
- Friends-only and private blips are regular posts
- Allows users to post regular blips freely
- Keeps announcement feed focused

---

## Troubleshooting

### Issue: User can't post but says they should be able to

```typescript
// Debug helper
import { getUserActiveAnnouncement } from '@/lib/services/announcements';
import { getTimeRemaining } from '@/types/announcement';

async function debug(userId: string) {
  const announcement = await getUserActiveAnnouncement(userId);

  if (announcement) {
    const time = getTimeRemaining(announcement);
    console.log('Active announcement:', announcement.id);
    console.log('Created at:', announcement.created_at);
    console.log('Expires at:', announcement.expires_at);
    console.log('Is expired?', time.isExpired);
    console.log('Time remaining:', time.totalSeconds, 'seconds');
  } else {
    console.log('No active announcement found');
  }
}
```

### Issue: Database constraint not working

Check if migration was applied:
```sql
-- Check if trigger exists
SELECT * FROM pg_trigger WHERE tgname = 'enforce_one_active_announcement_per_user';

-- Check if function exists
SELECT * FROM pg_proc WHERE proname = 'check_user_can_post_announcement';

-- Check if index exists
SELECT * FROM pg_indexes WHERE indexname = 'idx_blips_active_announcements_per_user';
```

### Issue: Race condition (two requests at same time)

The database trigger will catch this. The second request will fail with a database error, which the service layer will convert to a proper error response.

---

## Performance Considerations

1. **Index**: Partial index on `(user_id, created_at)` for fast lookups
2. **Query Efficiency**: Only checks public blips within 24 hours
3. **Caching**: Consider caching `canUserPostAnnouncement` result for 1-5 minutes
4. **Optimistic Updates**: Show UI based on local time calculations, validate on server

---

## Future Enhancements

1. **Configurable Duration**: Allow admins to change 24-hour period
2. **Premium Users**: Allow verified users multiple active announcements
3. **Grace Period**: Allow immediate repost if previous announcement had < 5 minutes of views
4. **Analytics**: Track how often users hit the limit

---

## Summary

The 24-hour announcement rule is now fully implemented with:

- **Type-safe** client-side validation
- **Database-level** enforcement for security
- **User-friendly** error messages with time remaining
- **Flexible** delete-to-reset functionality
- **Well-documented** API and usage examples

Users can now only post ONE active announcement per 24-hour period, with clear feedback and options to manage their active announcements.
