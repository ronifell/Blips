# Posting Flow Implementation Checklist

## Pre-Implementation Verification

### System Requirements
- [x] Announcement service exists at `/Users/kidheat/blipss/blipss/lib/services/announcements.ts`
- [x] Blip service exists at `/Users/kidheat/blipss/blipss/lib/services/blips.ts`
- [x] 24-hour rule is implemented and working
- [x] Database has `blips` table with `visibility` and `is_personalized` columns
- [x] Supabase client is configured

### Dependencies Installed
- [ ] `@react-native-async-storage/async-storage`
- [ ] `expo-constants`
- [ ] Supabase client libraries

---

## Implementation Steps

### Step 1: Copy Core Files ✅

All files have been created:

#### Service Layer
- [x] **Posting Service:** `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts`
  - Contains `createPost()`, `canUserPost()`, helper functions
  - Routes based on visibility
  - Handles error mapping

#### Type Definitions
- [x] **Posting Types:** `/Users/kidheat/blipss/blipss/types/postingFlow.ts`
  - `PostInput`, `PostResult`, `PostVisibility`, `PostError`
  - Helper functions and type guards
  - UI state management types

#### Hook Template
- [x] **React Hook Example:** `/Users/kidheat/blipss/blipss/hooks/usePostingFlow.example.ts`
  - State management
  - Pre-check and post creation
  - Error handling

#### Documentation
- [x] **Complete Summary:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_COMPLETE_SUMMARY.md`
- [x] **Integration Guide:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_INTEGRATION_GUIDE.md`
- [x] **Quick Reference:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_QUICK_REFERENCE.md`
- [x] **This Checklist:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_IMPLEMENTATION_CHECKLIST.md`

---

### Step 2: Integrate into Camera Screen

#### 2.1: Add Imports
```typescript
// In your camera/recording screen file
import {
  createPost,
  canUserPost,
  getErrorMessage,
  PostInput,
  PostVisibility,
} from '@/lib/services/postingFlow';
```

**Checklist:**
- [ ] Import `createPost` function
- [ ] Import `canUserPost` for pre-checks
- [ ] Import `getErrorMessage` for error display
- [ ] Import types (`PostInput`, `PostVisibility`)

#### 2.2: Add Visibility State
```typescript
const [selectedVisibility, setSelectedVisibility] = useState<PostVisibility>('public');
```

**Checklist:**
- [ ] Add state for selected visibility
- [ ] Default to preferred visibility (`'public'` or `'followers_only'`)

#### 2.3: Add Visibility Selector UI
```typescript
// Option 1: Buttons
<Button title="Public" onPress={() => setSelectedVisibility('public')} />
<Button title="Followers Only" onPress={() => setSelectedVisibility('followers_only')} />

// Option 2: Modal with descriptions
<VisibilityModal
  visible={showModal}
  selected={selectedVisibility}
  onSelect={setSelectedVisibility}
/>
```

**Checklist:**
- [ ] Create visibility selector component
- [ ] Show descriptions for each option
- [ ] Indicate restrictions (24-hour for public)
- [ ] Allow user to change before posting

#### 2.4: Implement Pre-Check (Optional but Recommended)
```typescript
async function handleStartRecording() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return alert('Please log in');

  const canPost = await canUserPost(user.id, selectedVisibility);
  if (!canPost.success) {
    Alert.alert('Cannot Post', canPost.message);
    return;
  }

  startCameraRecording();
}
```

**Checklist:**
- [ ] Check authentication before recording
- [ ] Call `canUserPost()` with selected visibility
- [ ] Handle blocking errors (show time remaining)
- [ ] Offer delete option for 24-hour violations
- [ ] Only start recording if check passes

#### 2.5: Implement Post Creation
```typescript
async function handlePostVideo(
  videoUrl: string,
  thumbnailUrl: string,
  latitude: number,
  longitude: number
) {
  const result = await createPost({
    videoUrl,
    thumbnailUrl,
    latitude,
    longitude,
    visibility: selectedVisibility,
  });

  if (result.success) {
    Alert.alert('Success!', result.message);
    navigation.navigate('Feed');
  } else {
    const errorMsg = getErrorMessage(result.error!, result.timeRemainingSeconds);
    Alert.alert('Error', errorMsg);
  }
}
```

**Checklist:**
- [ ] Call `createPost()` with video data
- [ ] Include selected visibility
- [ ] Handle success (navigate to feed)
- [ ] Handle errors (show user-friendly message)
- [ ] Offer delete option for 24-hour errors

#### 2.6: Implement Active Announcement Deletion
```typescript
import { deleteAnnouncement } from '@/lib/services/announcements';

async function handleDeleteActiveAnnouncement(announcementId: string) {
  try {
    const deleted = await deleteAnnouncement(announcementId);
    if (deleted) {
      Alert.alert('Deleted', 'You can now post a new announcement');
      // Optionally retry posting
    }
  } catch (error) {
    Alert.alert('Error', 'Failed to delete announcement');
  }
}
```

**Checklist:**
- [ ] Import `deleteAnnouncement` function
- [ ] Implement delete handler
- [ ] Show confirmation before delete
- [ ] Handle success (allow retry)
- [ ] Handle errors gracefully

---

### Step 3: Update UI/UX

#### 3.1: Add Loading States
```typescript
const [isUploading, setIsUploading] = useState(false);

// In upload function
setIsUploading(true);
try {
  await createPost({ ... });
} finally {
  setIsUploading(false);
}
```

**Checklist:**
- [ ] Show loading indicator during upload
- [ ] Disable buttons during upload
- [ ] Show progress text ("Posting...", "Uploading...")
- [ ] Handle loading state cleanup

#### 3.2: Add Error Display
```typescript
{error && (
  <View>
    <Text>{errorMessage}</Text>
    {error === 'active_announcement_exists' && (
      <Button title="Delete Active" onPress={handleDelete} />
    )}
  </View>
)}
```

**Checklist:**
- [ ] Display error messages prominently
- [ ] Show time remaining for 24-hour errors
- [ ] Provide action buttons (Delete, Retry, Cancel)
- [ ] Clear errors on retry

#### 3.3: Add Success Feedback
```typescript
if (result.success) {
  // Option 1: Alert
  Alert.alert('Success!', result.message);

  // Option 2: Toast
  Toast.show({ text: result.message });

  // Option 3: Navigate with success screen
  navigation.navigate('PostSuccess', { post: result.data });
}
```

**Checklist:**
- [ ] Show success message
- [ ] Provide navigation to view post
- [ ] Clear camera state
- [ ] Reset form

---

### Step 4: Testing

#### 4.1: Unit Tests
```typescript
// Test createPost with public visibility
test('creates public announcement', async () => {
  const result = await createPost({
    videoUrl: 'https://example.com/video.mp4',
    latitude: 40.7128,
    longitude: -74.0060,
    visibility: 'public',
  });
  expect(result.success).toBe(true);
});

// Test 24-hour rule
test('blocks public post when active announcement exists', async () => {
  // Create first post
  await createPost({ visibility: 'public', ... });

  // Try to create second post
  const result = await createPost({ visibility: 'public', ... });
  expect(result.success).toBe(false);
  expect(result.error).toBe('active_announcement_exists');
});

// Test followers-only (no restrictions)
test('allows multiple followers-only posts', async () => {
  const result1 = await createPost({ visibility: 'followers_only', ... });
  const result2 = await createPost({ visibility: 'followers_only', ... });
  expect(result1.success).toBe(true);
  expect(result2.success).toBe(true);
});
```

**Checklist:**
- [ ] Test public announcement creation
- [ ] Test 24-hour rule enforcement
- [ ] Test followers-only creation (unlimited)
- [ ] Test error cases (unauthorized, invalid location)
- [ ] Test delete and retry flow

#### 4.2: Integration Tests
```typescript
// Test full flow
test('full posting flow', async () => {
  // 1. Check can post
  const canPost = await canUserPost(userId, 'public');
  expect(canPost.success).toBe(true);

  // 2. Create post
  const result = await createPost({ visibility: 'public', ... });
  expect(result.success).toBe(true);

  // 3. Check cannot post again
  const canPostAgain = await canUserPost(userId, 'public');
  expect(canPostAgain.success).toBe(false);

  // 4. Delete and retry
  await deleteAnnouncement(result.data.id);
  const canPostAfterDelete = await canUserPost(userId, 'public');
  expect(canPostAfterDelete.success).toBe(true);
});
```

**Checklist:**
- [ ] Test complete flow (check → post → block → delete → retry)
- [ ] Test network error handling
- [ ] Test invalid input validation
- [ ] Test authentication errors

#### 4.3: Manual Testing
**Test Case 1: Public Announcement**
- [ ] Select "Public Announcement"
- [ ] Check if blocked (if within 24h of last post)
- [ ] Record video
- [ ] Post successfully
- [ ] Verify visible in explore feed
- [ ] Try to post again immediately (should block)
- [ ] Verify time remaining is shown

**Test Case 2: Followers Only**
- [ ] Select "Followers Only"
- [ ] No blocking check should occur
- [ ] Record video
- [ ] Post successfully
- [ ] Verify visible to followers only
- [ ] Post again immediately (should succeed)
- [ ] Verify unlimited posting works

**Test Case 3: Error Handling**
- [ ] Try posting without location (should fail)
- [ ] Try posting without authentication (should fail)
- [ ] Try posting with network error (should show retry)
- [ ] Try posting public with active announcement (should offer delete)

**Test Case 4: Delete Flow**
- [ ] Create public announcement
- [ ] Try to create another (should block)
- [ ] Click "Delete Active Announcement"
- [ ] Verify deletion success
- [ ] Create new announcement (should succeed)

---

### Step 5: Production Deployment

#### 5.1: Database Verification
**Checklist:**
- [ ] Verify `blips` table has `visibility` column
- [ ] Verify `blips` table has `is_personalized` column
- [ ] Verify 24-hour trigger is active (if using database enforcement)
- [ ] Test trigger manually (try creating duplicate announcements)

#### 5.2: Environment Configuration
**Checklist:**
- [ ] Verify Supabase credentials in environment
- [ ] Test in development environment
- [ ] Test in staging environment
- [ ] Deploy to production

#### 5.3: Monitoring
**Checklist:**
- [ ] Set up error logging for posting failures
- [ ] Monitor 24-hour rule violations
- [ ] Track posting success rates
- [ ] Monitor API response times

---

## Post-Implementation Validation

### Functionality Checklist
- [ ] Public announcements enforce 24-hour rule
- [ ] Followers-only posts have no restrictions
- [ ] Error messages are user-friendly
- [ ] Time remaining is displayed correctly
- [ ] Delete and retry flow works
- [ ] Network errors are handled gracefully
- [ ] Loading states are shown

### Performance Checklist
- [ ] Posting completes in < 5 seconds
- [ ] Pre-check completes in < 1 second
- [ ] No memory leaks in camera screen
- [ ] Images/videos are optimized before upload

### Security Checklist
- [ ] Authentication is required for all operations
- [ ] Location data is validated
- [ ] Followers-only posts are not visible to non-followers
- [ ] Public announcements are properly filtered by RLS

---

## Common Issues & Solutions

### Issue 1: "Cannot find module '@/lib/services/postingFlow'"
**Solution:** Verify file path and TypeScript path aliases in `tsconfig.json`

### Issue 2: Types not recognized
**Solution:** Import from correct path: `@/types/postingFlow`

### Issue 3: 24-hour check passes but post fails
**Solution:** This is expected - `createAnnouncement()` has built-in validation

### Issue 4: Followers-only posts not visible
**Solution:** Check follow relationships in database

### Issue 5: Time remaining not showing
**Solution:** Ensure `result.timeRemainingSeconds` is passed to `getErrorMessage()`

---

## Next Steps

After implementing:
1. [ ] Test thoroughly with test users
2. [ ] Monitor error rates in production
3. [ ] Gather user feedback on visibility options
4. [ ] Consider adding scheduled posts feature
5. [ ] Consider adding draft posts feature

---

## Documentation References

- **Quick Start:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_QUICK_REFERENCE.md`
- **Full Guide:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_INTEGRATION_GUIDE.md`
- **Complete Summary:** `/Users/kidheat/blipss/blipss/POSTING_FLOW_COMPLETE_SUMMARY.md`
- **Service Code:** `/Users/kidheat/blipss/blipss/lib/services/postingFlow.ts`
- **Types:** `/Users/kidheat/blipss/blipss/types/postingFlow.ts`
- **Hook Example:** `/Users/kidheat/blipss/blipss/hooks/usePostingFlow.example.ts`

---

## Support

For implementation help:
1. Review integration guide for detailed examples
2. Check quick reference for common patterns
3. Review hook example for React integration
4. Test with provided unit tests

---

**Last Updated:** 2025-10-27
**Implementation Status:** Ready for Integration
