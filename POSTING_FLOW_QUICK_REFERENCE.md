# Posting Flow Quick Reference

## One-Minute Integration Guide

### Import
```typescript
import {
  createPost,
  canUserPost,
  getErrorMessage,
  PostInput,
  PostVisibility,
} from '@/lib/services/postingFlow';
```

---

## Two Functions You Need

### 1. Check Before Recording (Optional)
```typescript
const canPost = await canUserPost(userId, 'public');
if (!canPost.success) {
  alert(canPost.message); // Shows time remaining
  return;
}
```

### 2. Create Post After Recording
```typescript
const result = await createPost({
  videoUrl: 'https://...',
  thumbnailUrl: 'https://...',
  latitude: 40.7128,
  longitude: -74.0060,
  visibility: 'public', // or 'followers_only'
});

if (result.success) {
  alert('Posted successfully!');
} else {
  alert(getErrorMessage(result.error!, result.timeRemainingSeconds));
}
```

---

## Key Rules

| Visibility | 24-Hour Rule | Visible To | Type |
|-----------|--------------|------------|------|
| `'public'` | YES (1 per 24h) | Everyone nearby | Announcement |
| `'followers_only'` | NO (unlimited) | Followers only | Regular Blip |

---

## Error Handling

```typescript
if (result.error === 'active_announcement_exists') {
  // User has active announcement
  // result.timeRemainingSeconds has time left
  // result.activeAnnouncementId has announcement ID

  // Option 1: Show time remaining
  alert(`Wait ${formatTimeRemaining(result.timeRemainingSeconds!)} to post`);

  // Option 2: Offer to delete active announcement
  const deleteAndPost = () => {
    await deleteAnnouncement(result.activeAnnouncementId!);
    await createPost({ ... }); // Try again
  };
}
```

---

## Complete Minimal Example

```typescript
import { createPost, canUserPost } from '@/lib/services/postingFlow';
import { supabase } from '@/lib/supabase';

async function handlePost(videoUrl: string, visibility: 'public' | 'followers_only') {
  // 1. Get current user
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return alert('Please log in');

  // 2. Check if can post (optional but recommended)
  const canPost = await canUserPost(user.id, visibility);
  if (!canPost.success) return alert(canPost.message);

  // 3. Create post
  const result = await createPost({
    videoUrl,
    thumbnailUrl: '...',
    latitude: 40.7128,
    longitude: -74.0060,
    visibility,
  });

  // 4. Handle result
  if (result.success) {
    alert('Success!');
  } else {
    alert(result.message || 'Failed to post');
  }
}
```

---

## Files

- **Service:** `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts`
- **Full Guide:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_INTEGRATION_GUIDE.md`
- **24h Rule:** `/Users/kidheat/blipss/blipss/ANNOUNCEMENT_24HOUR_RULE_SUMMARY.md`

---

**That's it!** Two functions, one check before, one post after. Done.
