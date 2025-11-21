# Posting Flow Integration Guide

## Overview

This guide explains how to integrate the posting logic that respects visibility settings (public vs followers only) into your camera recording flow.

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    POSTING FLOW ARCHITECTURE                     │
└─────────────────────────────────────────────────────────────────┘

User Selects "Public Announcement":
  ├─> Check canUserPost(userId, 'public')
  │   └─> Checks 24-hour rule via canUserPostAnnouncement()
  ├─> If blocked: Show error with time remaining
  ├─> If allowed: Record video
  └─> Create post via createPost({ visibility: 'public' })
      └─> Calls createAnnouncement()
          ├─> Creates blip with visibility='public'
          ├─> Sets is_personalized=false
          └─> Subject to 24-hour rule

User Selects "Followers Only":
  ├─> NO 24-hour check (unlimited posts)
  ├─> Record video immediately
  └─> Create post via createPost({ visibility: 'followers_only' })
      └─> Calls createBlip()
          ├─> Creates blip with visibility='friends_only'
          ├─> Sets is_personalized=false
          └─> NOT an announcement (no restrictions)
```

---

## Key Service File

**Location:** `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts`

### Main Functions

1. **`createPost(input: PostInput): Promise<PostResult>`**
   - Routes posting based on visibility
   - Handles both public and followers-only posts
   - Returns success or error with details

2. **`canUserPost(userId: string, visibility: PostVisibility): Promise<AnnouncementResult<boolean>>`**
   - Pre-validates posting eligibility
   - Checks 24-hour rule for public posts only
   - Returns immediately for followers-only (no restrictions)

3. **`formatTimeRemaining(seconds: number): string`**
   - Formats seconds into human-readable time
   - Used for displaying 24-hour rule errors

4. **`getErrorMessage(error: PostError, timeRemainingSeconds?: number): string`**
   - Generates user-friendly error messages
   - Includes time remaining for 24-hour violations

---

## Integration Steps

### Step 1: Import the Service

```typescript
import {
  createPost,
  canUserPost,
  getErrorMessage,
  PostInput,
  PostResult,
  PostVisibility,
} from '@/lib/services/postingFlow';
```

### Step 2: Pre-Recording Validation (Optional but Recommended)

**When to use:** Before starting camera recording, to avoid wasting user's time.

```typescript
import { Alert } from 'react-native';

async function handleStartRecording(selectedVisibility: PostVisibility) {
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    Alert.alert('Error', 'Please log in to post');
    return;
  }

  // Check if user can post with selected visibility
  const canPost = await canUserPost(user.id, selectedVisibility);

  if (!canPost.success) {
    // Show error with option to delete active announcement
    Alert.alert(
      'Cannot Post',
      canPost.message,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Active Announcement',
          style: 'destructive',
          onPress: () => handleDeleteActiveAnnouncement(canPost.activeAnnouncementId!),
        },
      ]
    );
    return;
  }

  // User can post - start recording
  startCameraRecording();
}
```

### Step 3: Post-Recording Upload

**When to use:** After user has recorded video and selected visibility.

```typescript
async function handlePostVideo(
  videoUrl: string,
  thumbnailUrl: string,
  latitude: number,
  longitude: number,
  visibility: PostVisibility
) {
  try {
    // Show loading indicator
    setIsUploading(true);

    // Create the post
    const result: PostResult = await createPost({
      videoUrl,
      thumbnailUrl,
      latitude,
      longitude,
      visibility,
    });

    if (result.success) {
      // Success - navigate to feed
      Alert.alert('Success!', result.message, [
        {
          text: 'View',
          onPress: () => {
            if (visibility === 'public') {
              navigation.navigate('ExploreTab');
            } else {
              navigation.navigate('HomeTab');
            }
          },
        },
      ]);
    } else {
      // Error - show user-friendly message
      const errorMsg = getErrorMessage(
        result.error!,
        result.timeRemainingSeconds
      );

      Alert.alert('Error', errorMsg, [
        { text: 'OK', style: 'cancel' },
        // If 24-hour rule error, offer to delete
        ...(result.error === 'active_announcement_exists'
          ? [
              {
                text: 'Delete Active Announcement',
                style: 'destructive',
                onPress: () => handleDeleteActiveAnnouncement(result.activeAnnouncementId!),
              },
            ]
          : []),
      ]);
    }
  } catch (error) {
    console.error('Error posting video:', error);
    Alert.alert('Error', 'Failed to post video. Please try again.');
  } finally {
    setIsUploading(false);
  }
}
```

### Step 4: Handle Active Announcement Deletion

```typescript
import { deleteAnnouncement } from '@/lib/services/announcements';

async function handleDeleteActiveAnnouncement(announcementId: string) {
  try {
    const deleted = await deleteAnnouncement(announcementId);

    if (deleted) {
      Alert.alert(
        'Deleted',
        'Your active announcement has been deleted. You can now post a new one.',
        [
          {
            text: 'Post Now',
            onPress: () => handleStartRecording('public'),
          },
        ]
      );
    } else {
      Alert.alert('Error', 'Failed to delete announcement. Please try again.');
    }
  } catch (error) {
    console.error('Error deleting announcement:', error);
    Alert.alert('Error', 'Failed to delete announcement.');
  }
}
```

---

## Complete Camera Flow Example

```typescript
import React, { useState } from 'react';
import { View, Button, Alert } from 'react-native';
import {
  createPost,
  canUserPost,
  getErrorMessage,
  PostVisibility,
} from '@/lib/services/postingFlow';
import { deleteAnnouncement } from '@/lib/services/announcements';
import { supabase } from '@/lib/supabase';

export default function CameraRecordingScreen() {
  const [selectedVisibility, setSelectedVisibility] = useState<PostVisibility>('public');
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [recordedVideo, setRecordedVideo] = useState<{
    videoUrl: string;
    thumbnailUrl: string;
  } | null>(null);

  // Step 1: User selects visibility
  const handleVisibilitySelect = (visibility: PostVisibility) => {
    setSelectedVisibility(visibility);
  };

  // Step 2: Pre-recording check
  const handleStartRecording = async () => {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      Alert.alert('Error', 'Please log in to post');
      return;
    }

    // Check if user can post
    const canPost = await canUserPost(user.id, selectedVisibility);

    if (!canPost.success) {
      Alert.alert(
        'Cannot Post',
        canPost.message,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete Active Announcement',
            style: 'destructive',
            onPress: () => handleDeleteActiveAnnouncement(canPost.activeAnnouncementId!),
          },
        ]
      );
      return;
    }

    // Start recording
    setIsRecording(true);
    // ... camera recording logic
  };

  // Step 3: After recording, upload video
  const handleFinishRecording = async (
    videoUrl: string,
    thumbnailUrl: string,
    latitude: number,
    longitude: number
  ) => {
    setIsRecording(false);
    setIsUploading(true);

    try {
      const result = await createPost({
        videoUrl,
        thumbnailUrl,
        latitude,
        longitude,
        visibility: selectedVisibility,
      });

      if (result.success) {
        Alert.alert('Success!', result.message, [
          {
            text: 'View',
            onPress: () => {
              // Navigate to appropriate feed
            },
          },
        ]);
      } else {
        const errorMsg = getErrorMessage(
          result.error!,
          result.timeRemainingSeconds
        );

        Alert.alert('Error', errorMsg);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to post video');
    } finally {
      setIsUploading(false);
    }
  };

  // Step 4: Delete active announcement
  const handleDeleteActiveAnnouncement = async (announcementId: string) => {
    try {
      const deleted = await deleteAnnouncement(announcementId);

      if (deleted) {
        Alert.alert('Deleted', 'You can now post a new announcement');
        handleStartRecording();
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to delete announcement');
    }
  };

  return (
    <View>
      {/* Visibility selector */}
      <Button
        title="Public Announcement"
        onPress={() => handleVisibilitySelect('public')}
      />
      <Button
        title="Followers Only"
        onPress={() => handleVisibilitySelect('followers_only')}
      />

      {/* Record button */}
      <Button
        title="Start Recording"
        onPress={handleStartRecording}
        disabled={isRecording || isUploading}
      />

      {/* Camera view and upload logic here */}
    </View>
  );
}
```

---

## UI/UX Best Practices

### 1. Visibility Selection Modal

Show modal after recording to let user choose visibility:

```typescript
<Modal visible={showVisibilityModal}>
  <View>
    <Text>Choose Visibility</Text>

    {/* Public Announcement */}
    <TouchableOpacity onPress={() => handleSelectVisibility('public')}>
      <Text>Public Announcement</Text>
      <Text>Visible to everyone nearby for 24 hours</Text>
      <Text>Limited to one per 24 hours</Text>
    </TouchableOpacity>

    {/* Followers Only */}
    <TouchableOpacity onPress={() => handleSelectVisibility('followers_only')}>
      <Text>Followers Only</Text>
      <Text>Visible only to your followers</Text>
      <Text>No posting limits</Text>
    </TouchableOpacity>
  </View>
</Modal>
```

### 2. 24-Hour Rule Error Display

When user hits 24-hour limit:

```typescript
Alert.alert(
  'Active Announcement Exists',
  `You already have an active announcement. Please wait ${timeLeft} or delete your current announcement to post a new one.`,
  [
    { text: 'Cancel', style: 'cancel' },
    {
      text: 'View Current Announcement',
      onPress: () => navigation.navigate('MyAnnouncement', { id: activeAnnouncementId }),
    },
    {
      text: 'Delete & Post New',
      style: 'destructive',
      onPress: () => handleDeleteAndPost(activeAnnouncementId),
    },
  ]
);
```

### 3. Loading States

```typescript
{isUploading && (
  <View>
    <ActivityIndicator />
    <Text>
      {selectedVisibility === 'public'
        ? 'Posting public announcement...'
        : 'Posting to followers...'}
    </Text>
  </View>
)}
```

---

## Error Handling Reference

| Error Type | Visibility | When It Occurs | User Action |
|------------|-----------|----------------|-------------|
| `active_announcement_exists` | Public | User has active announcement within 24h | Wait or delete active announcement |
| `unauthorized` | Both | User not logged in | Log in |
| `validation_error` | Both | Invalid input data | Check video/location data |
| `invalid_location` | Both | Missing or invalid coordinates | Enable location services |
| `network_error` | Both | Network failure | Check connection and retry |

---

## Testing Checklist

- [ ] Public announcement creation succeeds when no active announcement
- [ ] Public announcement creation fails with 24-hour error when active announcement exists
- [ ] Error message shows correct time remaining
- [ ] Followers-only post creation succeeds (no 24-hour check)
- [ ] Can create multiple followers-only posts without restriction
- [ ] Deleting active announcement allows immediate new public post
- [ ] Network errors are handled gracefully
- [ ] Invalid location data is rejected
- [ ] Unauthorized users see login prompt

---

## Advanced Features

### Show Time Remaining in UI

```typescript
import { getUserActiveAnnouncement } from '@/lib/services/announcements';
import { getTimeRemaining, formatTimeRemaining } from '@/types/announcement';

async function showAnnouncementStatus(userId: string) {
  const announcement = await getUserActiveAnnouncement(userId);

  if (announcement) {
    const timeLeft = getTimeRemaining(announcement);
    const formattedTime = formatTimeRemaining(announcement);

    return {
      hasActive: true,
      timeRemaining: formattedTime,
      canPost: timeLeft.isExpired,
    };
  }

  return { hasActive: false, canPost: true };
}
```

### Pre-populate Visibility Based on User State

```typescript
async function getRecommendedVisibility(userId: string): Promise<PostVisibility> {
  const canPostPublic = await canUserPost(userId, 'public');

  if (canPostPublic.success) {
    return 'public'; // Default to public if allowed
  } else {
    return 'followers_only'; // Fall back to followers-only
  }
}
```

---

## Key Rules Summary

1. **Public Announcements:**
   - Subject to 24-hour rule (one active per 24 hours)
   - Created as blips with `visibility='public'` and `is_personalized=false`
   - Visible to everyone in explore feed
   - Automatically expire after 24 hours

2. **Followers Only Posts:**
   - NO 24-hour restriction (unlimited posts)
   - Created as blips with `visibility='friends_only'` and `is_personalized=false`
   - Only visible to followers
   - NOT considered announcements

3. **Error Handling:**
   - Always provide user-friendly messages
   - Include time remaining for 24-hour violations
   - Offer option to delete active announcement
   - Handle network errors gracefully

---

## Related Files

- **Posting Service:** `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts`
- **Announcement Service:** `/Users/kidheat/blipss/blipss/lib/services/announcements.ts`
- **Blip Service:** `/Users/kidheat/blipss/blipss/lib/services/blips.ts`
- **Announcement Types:** `/Users/kidheat/blipss/blipss/types/announcement.ts`
- **24-Hour Rule Summary:** `/Users/kidheat/blipss/blipss/ANNOUNCEMENT_24HOUR_RULE_SUMMARY.md`

---

## Support

For questions or issues with the posting flow integration, refer to:
- Full announcement implementation guide
- Database migration files
- Existing blip service documentation

---

**Last Updated:** 2025-10-27
