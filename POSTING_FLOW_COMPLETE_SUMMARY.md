# Posting Flow - Complete Implementation Summary

## Overview

A comprehensive posting system that handles two types of posts with different visibility and restriction rules:

1. **Public Announcements** - Visible to everyone, subject to 24-hour rule
2. **Followers Only Posts** - Visible to followers, unlimited posting

---

## System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                    POSTING FLOW SYSTEM                           │
└─────────────────────────────────────────────────────────────────┘

📱 UI Layer (Camera Screen)
   ├─> User selects visibility (public or followers_only)
   ├─> Optional: Pre-check with canUserPost()
   └─> After recording: Call createPost()

🔧 Service Layer (postingFlow.ts)
   ├─> createPost()
   │   ├─> If public: createPublicAnnouncement()
   │   │   └─> calls createAnnouncement() (24h check)
   │   └─> If followers_only: createFollowersOnlyPost()
   │       └─> calls createBlip() (no restrictions)
   └─> canUserPost()
       └─> Routes to canUserPostAnnouncement() for public only

💾 Data Layer (Supabase)
   ├─> Public: blips table (visibility='public', is_personalized=false)
   ├─> Followers: blips table (visibility='friends_only', is_personalized=false)
   └─> 24h enforcement: Database trigger + service validation
```

---

## Key Files Created

| File | Purpose | Location |
|------|---------|----------|
| **Main Service** | Core posting logic | `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts` |
| **Types** | TypeScript definitions | `/Users/kidheat/blipss/blipss/types/postingFlow.ts` |
| **Hook Example** | React hook template | `/Users/kidheat/blipss/blipss/hooks/usePostingFlow.example.ts` |
| **Integration Guide** | Complete implementation guide | `/Users/kidheat/blipss/blipss/POSTING_FLOW_INTEGRATION_GUIDE.md` |
| **Quick Reference** | One-page cheat sheet | `/Users/kidheat/blipss/blipss/POSTING_FLOW_QUICK_REFERENCE.md` |
| **This Summary** | Complete overview | `/Users/kidheat/blipss/blipss/POSTING_FLOW_COMPLETE_SUMMARY.md` |

---

## Implementation Details

### Public Announcements

**Characteristics:**
- Visibility: `'public'`
- Stored as: Blip with `visibility='public'`, `is_personalized=false`
- Restriction: 1 active announcement per 24 hours
- Visible to: Everyone within 20-mile radius
- Expires: After 24 hours
- Feed: Explore/Announcements feed

**Flow:**
```typescript
User selects "Public Announcement"
  ↓
Call canUserPost(userId, 'public')
  ↓
Check 24-hour rule via canUserPostAnnouncement()
  ↓
If blocked: Show error with time remaining
If allowed: Proceed to recording
  ↓
After recording: Call createPost({ visibility: 'public' })
  ↓
Routes to createPublicAnnouncement()
  ↓
Calls createAnnouncement() (has built-in 24h validation)
  ↓
Success: Returns announcement data
Error: Returns error with time remaining
```

### Followers Only Posts

**Characteristics:**
- Visibility: `'friends_only'`
- Stored as: Blip with `visibility='friends_only'`, `is_personalized=false`
- Restriction: None (unlimited posts)
- Visible to: Only followers
- Expires: Never (normal blip lifecycle)
- Feed: Home/Friends feed

**Flow:**
```typescript
User selects "Followers Only"
  ↓
Call canUserPost(userId, 'followers_only')
  ↓
Returns success immediately (no 24h check)
  ↓
Proceed to recording
  ↓
After recording: Call createPost({ visibility: 'followers_only' })
  ↓
Routes to createFollowersOnlyPost()
  ↓
Calls createBlip({ visibility: 'friends_only' })
  ↓
Success: Returns blip data
Error: Returns network/validation error
```

---

## Core API Functions

### 1. `createPost(input: PostInput): Promise<PostResult>`

**Purpose:** Main function to create a post with visibility handling

**Input:**
```typescript
{
  videoUrl: string;        // Required
  thumbnailUrl?: string;   // Optional
  latitude: number;        // Required
  longitude: number;       // Required
  visibility: 'public' | 'followers_only'; // Required
}
```

**Output:**
```typescript
{
  success: boolean;
  data?: Announcement | Blip;
  error?: PostError;
  message?: string;
  timeRemainingSeconds?: number;      // For 24h errors
  activeAnnouncementId?: string;      // For 24h errors
}
```

**Example:**
```typescript
const result = await createPost({
  videoUrl: 'https://...',
  thumbnailUrl: 'https://...',
  latitude: 40.7128,
  longitude: -74.0060,
  visibility: 'public',
});

if (result.success) {
  console.log('Posted!', result.data);
} else {
  console.error(result.message);
}
```

### 2. `canUserPost(userId: string, visibility: PostVisibility): Promise<AnnouncementResult<boolean>>`

**Purpose:** Check if user can post before recording (optional but recommended)

**Input:**
```typescript
userId: string;
visibility: 'public' | 'followers_only';
```

**Output:**
```typescript
{
  success: boolean;
  data: boolean;
  error?: string;
  message?: string;
  timeRemainingSeconds?: number;
  activeAnnouncementId?: string;
}
```

**Example:**
```typescript
const canPost = await canUserPost(userId, 'public');

if (!canPost.success) {
  alert(canPost.message); // "Wait 5h 23m or delete..."
  return;
}

// Proceed with recording
```

### 3. Helper Functions

```typescript
// Format time remaining
formatTimeRemaining(seconds: number): string
// Example: formatTimeRemaining(19380) → "5h 23m"

// Get user-friendly error message
getErrorMessage(error: PostError, timeRemainingSeconds?: number): string

// Get success message
getPostSuccessMessage(visibility: PostVisibility): string
```

---

## Error Handling

### Error Types

| Error | When | User Action |
|-------|------|-------------|
| `active_announcement_exists` | Public post within 24h | Wait or delete active |
| `unauthorized` | Not logged in | Log in |
| `validation_error` | Invalid input | Fix input |
| `invalid_location` | Bad coordinates | Enable location |
| `network_error` | Connection issue | Retry |
| `unknown_error` | Unexpected error | Retry |

### 24-Hour Rule Error

When user has active announcement:
```typescript
{
  success: false,
  error: 'active_announcement_exists',
  message: 'You already have an active announcement. Please wait 5h 23m...',
  timeRemainingSeconds: 19380,
  activeAnnouncementId: 'abc-123',
}
```

**UI Pattern:**
```typescript
Alert.alert(
  'Active Announcement',
  result.message,
  [
    { text: 'Cancel' },
    {
      text: 'Delete & Post New',
      style: 'destructive',
      onPress: async () => {
        await deleteAnnouncement(result.activeAnnouncementId);
        // Retry posting
      },
    },
  ]
);
```

---

## Integration Patterns

### Pattern 1: Pre-Check Before Recording

**When:** User selects visibility before recording

```typescript
async function handleStartRecording(visibility: PostVisibility) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return alert('Please log in');

  // Check if can post
  const canPost = await canUserPost(user.id, visibility);
  if (!canPost.success) {
    return alert(canPost.message);
  }

  // Start recording
  startCamera();
}
```

### Pattern 2: Check After Recording

**When:** User selects visibility after recording

```typescript
async function handlePost(videoUrl: string, visibility: PostVisibility) {
  const result = await createPost({
    videoUrl,
    thumbnailUrl: '...',
    latitude: currentLat,
    longitude: currentLng,
    visibility,
  });

  if (result.success) {
    navigation.navigate('Feed');
  } else if (result.error === 'active_announcement_exists') {
    // Offer to delete
    showDeleteOption(result.activeAnnouncementId);
  } else {
    alert(result.message);
  }
}
```

### Pattern 3: Using React Hook

**When:** Complex camera screen with state management

```typescript
import { usePostingFlow } from '@/hooks/usePostingFlow';

function CameraScreen() {
  const {
    selectedVisibility,
    setSelectedVisibility,
    checkCanPost,
    createPost,
    isLoading,
  } = usePostingFlow();

  // Pre-check
  const handleRecord = async () => {
    const canPost = await checkCanPost();
    if (canPost) startRecording();
  };

  // Post-recording
  const handleUpload = async (videoUrl: string) => {
    await createPost({ videoUrl, ... });
  };

  return (
    <View>
      <VisibilitySelector
        value={selectedVisibility}
        onChange={setSelectedVisibility}
        disabled={isLoading}
      />
      <RecordButton onPress={handleRecord} disabled={isLoading} />
    </View>
  );
}
```

---

## Testing Checklist

### Unit Tests
- [ ] `createPost()` with public visibility
- [ ] `createPost()` with followers_only visibility
- [ ] `canUserPost()` with no active announcement
- [ ] `canUserPost()` with active announcement
- [ ] Input validation (missing fields)
- [ ] Error message formatting

### Integration Tests
- [ ] Create public announcement when allowed
- [ ] Block public announcement when active exists
- [ ] Create followers_only post without restrictions
- [ ] Delete active announcement and post new
- [ ] Network error handling
- [ ] Invalid location handling

### E2E Tests
- [ ] Full flow: Select public → Check → Record → Post
- [ ] Full flow: Select followers → Record → Post (no check)
- [ ] Error flow: Block on active announcement
- [ ] Error flow: Delete and retry
- [ ] Multiple followers_only posts in succession

---

## Database Schema

### Blips Table

Both public announcements and followers-only posts are stored in the `blips` table:

```sql
CREATE TABLE blips (
  id UUID PRIMARY KEY,
  user_id UUID REFERENCES users(id),
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  latitude FLOAT NOT NULL,
  longitude FLOAT NOT NULL,
  visibility TEXT CHECK (visibility IN ('public', 'friends_only', 'private')),
  is_personalized BOOLEAN DEFAULT false,
  created_at TIMESTAMP DEFAULT NOW(),
  -- ... other fields
);
```

**Public Announcements:**
- `visibility = 'public'`
- `is_personalized = false`
- Subject to 24-hour trigger

**Followers Only Posts:**
- `visibility = 'friends_only'`
- `is_personalized = false`
- Not subject to 24-hour trigger

---

## Key Rules Summary

### Public Announcements
✅ Visible to everyone nearby
✅ Expires after 24 hours
✅ ONE active per 24 hours
✅ Counts toward 24-hour limit
✅ Database trigger enforces limit
✅ Service layer validates before insert

### Followers Only Posts
✅ Visible to followers only
✅ No expiration (normal blip lifecycle)
✅ UNLIMITED posts
❌ NOT announcements
❌ NOT subject to 24-hour rule
❌ Not in explore feed

---

## Performance Considerations

### Caching
- Cache `canUserPost()` result for 1 minute to avoid repeated checks
- Invalidate cache after successful post or delete

### Network Resilience
- Retry logic built into `createBlip()` (3 retries with exponential backoff)
- `createAnnouncement()` already has retry logic
- Handle offline scenarios gracefully

### Optimistic Updates
- Show success state immediately
- Roll back on error
- Queue posts for retry when offline

---

## Security Considerations

### Privacy
- `friends_only` visibility respects follow relationships
- `is_personalized = false` ensures no targeted privacy leaks
- RLS policies enforce visibility rules at database level

### Validation
- Location coordinates validated (lat: -90 to 90, lng: -180 to 180)
- Video URL validated (must be non-empty)
- User authentication required for all operations

### Rate Limiting
- 24-hour rule prevents spam for public announcements
- Database trigger provides server-side enforcement
- Service validation provides immediate feedback

---

## Migration Path

### From Old System
If migrating from an older posting system:

1. **Update imports:**
   ```typescript
   // Old
   import { createAnnouncement } from '@/lib/services/announcements';

   // New
   import { createPost } from '@/lib/services/postingFlow';
   ```

2. **Update function calls:**
   ```typescript
   // Old
   await createAnnouncement({ video_url, ... });

   // New
   await createPost({ videoUrl, visibility: 'public', ... });
   ```

3. **Handle visibility:**
   ```typescript
   // Old - always public
   await createAnnouncement({ ... });

   // New - specify visibility
   await createPost({ visibility: 'public', ... });
   // or
   await createPost({ visibility: 'followers_only', ... });
   ```

---

## Troubleshooting

### Issue: 24-hour check passes but post fails

**Cause:** Race condition - another post created between check and post

**Solution:** `createAnnouncement()` has built-in validation, will return error

### Issue: Followers-only post not visible to followers

**Cause:** User relationship not in `follows` or `friend_requests` table

**Solution:** Verify follow relationships in database

### Issue: Network error on post creation

**Cause:** Connection timeout or server error

**Solution:** Retry with exponential backoff (built-in to `createBlip()`)

---

## Future Enhancements

### Planned
- [ ] Draft posts (save before posting)
- [ ] Scheduled followers-only posts
- [ ] Batch posting
- [ ] Post analytics

### Considerations
- [ ] Push notifications for post status
- [ ] Background upload queue
- [ ] Offline posting with sync
- [ ] Post editing (within time window)

---

## Related Documentation

- **24-Hour Rule:** `/Users/kidheat/blipss/blipss/ANNOUNCEMENT_24HOUR_RULE_SUMMARY.md`
- **Announcement Implementation:** `/Users/kidheat/blipss/blipss/ANNOUNCEMENT_24HOUR_RULE_IMPLEMENTATION.md`
- **Integration Guide:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_INTEGRATION_GUIDE.md`
- **Quick Reference:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_QUICK_REFERENCE.md`

---

## Contact & Support

For questions or issues:
1. Check integration guide for examples
2. Review quick reference for common patterns
3. Check existing announcement service implementation
4. Verify database migrations are applied

---

**Last Updated:** 2025-10-27
**Version:** 1.0.0
**Status:** Production Ready
