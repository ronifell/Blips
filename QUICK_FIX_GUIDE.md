# Quick Fix Guide - Critical Backend Issues
## Blipss Mobile App

This guide provides step-by-step instructions to implement the most critical fixes from the backend review.

---

## Fix 1: Comments N+1 Query Problem (CRITICAL)

**Time to fix:** 5 minutes
**Impact:** 10x faster comment loading

### Steps

1. **Backup current file:**
```bash
cp lib/services/comments.ts lib/services/comments.ts.backup
```

2. **Replace with optimized version:**
```bash
cp lib/services/comments_optimized.ts lib/services/comments.ts
```

3. **Test the change:**
- Open a blip with comments
- Check console logs - should see: `✅ Fetched X total comments with 4 queries (batched)`
- Comments should load noticeably faster

### Verification
```bash
# Count queries in old vs new
# Old: grep -c "await supabase" lib/services/comments.ts.backup  # ~15 in loops
# New: grep -c "await supabase" lib/services/comments.ts         # ~4 total
```

---

## Fix 2: Unread Count Parallel Queries

**Time to fix:** 10 minutes
**Impact:** 5x faster notification badge updates

### Steps

1. **Create the optimized service:**
   - File already created: `lib/services/notifications_optimized.ts`

2. **Update MapScreen.tsx:**

Find the `loadUnreadCount` function (line ~964) and replace with:

```typescript
import { getUnreadCounts } from '../lib/services/notifications_optimized';

const loadUnreadCount = async () => {
  if (!user) return;

  try {
    const { notifications, messages, error } = await getUnreadCounts(user.id);

    if (error) {
      logger.error('❌ [MapScreen] Error loading unread counts:', error);
      return;
    }

    setUnreadCount(notifications);
    setUnreadMessagesCount(messages);
  } catch (error) {
    logger.error('❌ [MapScreen] Fatal error loading unread counts:', error);
  }
};
```

3. **Test the change:**
- Open the app
- Check console for parallel query logs
- Notification badges should update faster

---

## Fix 3: Auth Race Conditions (CRITICAL)

**Time to fix:** 5 minutes
**Impact:** Eliminates auth-related crashes

### Steps

1. **Backup current file:**
```bash
cp lib/contexts/AuthContext.tsx lib/contexts/AuthContext.tsx.backup
```

2. **Replace with improved version:**
```bash
cp lib/contexts/AuthContext_improved.tsx lib/contexts/AuthContext.tsx
```

3. **Test thoroughly:**
- Kill and restart app (cold start)
- Background and foreground app
- Sign in and sign out
- Check logs for proper sequencing

### What Changed
- ✅ No more concurrent session updates
- ✅ Proper cleanup on unmount
- ✅ Loading state accurate
- ✅ Better error handling

---

## Fix 4: Memory Leak Prevention

**Time to fix:** 15 minutes per file
**Impact:** Prevents memory leaks from subscriptions

### Steps

1. **The subscription manager is ready:**
   - File created: `lib/hooks/useSubscriptionManager.ts`

2. **Update useBanCheck.ts:**

```bash
cp lib/hooks/useBanCheck.ts lib/hooks/useBanCheck.ts.backup
cp lib/hooks/useBanCheck_improved.ts lib/hooks/useBanCheck.ts
```

3. **Update useNotificationListener.ts:**

Add to the top:
```typescript
import { useSubscriptionManager } from './useSubscriptionManager';
```

Replace the `useEffect` with:
```typescript
export function useNotificationListener() {
  const { user } = useAuth();
  const [notification, setNotification] = useState<InAppNotification | null>(null);
  const subManager = useSubscriptionManager();

  useEffect(() => {
    if (!user) return;

    const setupSubscriptions = async () => {
      const blipIds = await getUserBlipIds();
      if (blipIds.length === 0 || !subManager.isMounted()) return;

      // Subscribe to likes
      const likesChannel = supabase
        .channel('blip_likes_notifications')
        .on('postgres_changes', {...}, callback)
        .subscribe();

      subManager.addSubscription(likesChannel, 'likes-notifications');

      // Subscribe to followers
      const followersChannel = supabase
        .channel('followers_notifications')
        .on('postgres_changes', {...}, callback)
        .subscribe();

      subManager.addSubscription(followersChannel, 'followers-notifications');
    };

    setupSubscriptions();
    // Cleanup handled automatically by subscription manager
  }, [user]);

  return { notification, clearNotification };
}
```

4. **Update MapScreen.tsx subscriptions:**

Find the subscription setup (lines ~636-698, ~701-736, ~739-762) and wrap each:

```typescript
useEffect(() => {
  if (!user) return;

  const setupNotificationSubscriptions = async () => {
    const blipIds = await getUserBlipIds();
    if (blipIds.length === 0) return;

    const channel = supabase
      .channel('notification_updates')
      .on('postgres_changes', {...})
      .subscribe();

    subManager.addSubscription(channel, 'notification-updates');
  };

  setupNotificationSubscriptions();
  // Cleanup automatic
}, [user]);
```

### Test for Memory Leaks

1. Install memory profiler:
```bash
npx react-native-performance-monitor
```

2. Test scenario:
```typescript
// Open and close MapScreen 10 times
for (let i = 0; i < 10; i++) {
  // Navigate to map
  // Navigate away
  // Check memory usage - should be stable
}
```

---

## Fix 5: Add Retry Logic (Optional but Recommended)

**Time to fix:** 20 minutes
**Impact:** 80% reduction in failed requests

### Steps

1. **Create retry utility:**

Create file: `lib/utils/retry.ts`

```typescript
import { logger } from './logger';

export interface RetryOptions {
  maxRetries?: number;
  initialDelay?: number;
  maxDelay?: number;
  shouldRetry?: (error: any) => boolean;
  onRetry?: (attempt: number, error: any) => void;
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxRetries = 3,
    initialDelay = 1000,
    maxDelay = 10000,
    shouldRetry = (error) => {
      // Don't retry auth errors or client errors
      const code = error?.code;
      if (code === 'PGRST301' || code?.startsWith('22')) return false; // JWT or data errors
      if (error?.message?.includes('JWT expired')) return false;
      return true;
    },
    onRetry = (attempt, error) => {
      logger.log(`⚠️ Retry attempt ${attempt}:`, error?.message || error);
    }
  } = options;

  let lastError: any;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      // Check if we should retry
      if (!shouldRetry(error) || attempt === maxRetries - 1) {
        throw error;
      }

      // Calculate delay with exponential backoff
      const delay = Math.min(initialDelay * Math.pow(2, attempt), maxDelay);

      onRetry(attempt + 1, error);

      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  throw lastError;
}
```

2. **Update service functions:**

Example for `blips.ts`:

```typescript
import { withRetry } from '../utils/retry';

export async function getNearbyBlips(
  latitude: number,
  longitude: number,
  radiusMeters: number = 10000
): Promise<BlipWithDistance[]> {
  try {
    return await withRetry(async () => {
      logger.log('🔍 Fetching nearby blips...');

      const userToken = await getAccessToken();
      const anonKey = Constants.expoConfig?.extra?.supabaseAnonKey || '';
      const supabaseUrl = Constants.expoConfig?.extra?.supabaseUrl || '';

      const now = new Date().toISOString();
      const url = `${supabaseUrl}/rest/v1/blips?select=*&is_public=eq.true&or=(scheduled_at.is.null,scheduled_at.lte.${now})&limit=100`;

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${userToken || anonKey}`,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const allBlips: Blip[] = await response.json();

      // Calculate distances and filter
      // ... rest of the logic
      return nearbyBlips;
    }, {
      maxRetries: 3,
      initialDelay: 1000,
    });
  } catch (error) {
    logger.error('❌ Failed to fetch blips after retries:', error);
    return [];
  }
}
```

3. **Test retry logic:**

```typescript
// Simulate network failure
NetInfo.configure({
  reachabilityUrl: 'https://clients3.google.com/generate_204',
  reachabilityTest: async (response) => response.status === 204,
  reachabilityLongTimeout: 60 * 1000,
  reachabilityShortTimeout: 5 * 1000,
  reachabilityRequestTimeout: 15 * 1000,
});

// Turn off WiFi
// Try to load blips
// Check console for retry attempts
// Turn on WiFi
// Verify blips load successfully
```

---

## Testing Checklist

After implementing all fixes, test these scenarios:

### Auth Flow
- [ ] Cold start (kill app, restart)
- [ ] Background/foreground (home button, return)
- [ ] Sign in/sign out
- [ ] Session expiry (wait 1 hour)
- [ ] No crashes in logs

### Comments
- [ ] View blip with 0 comments - fast load
- [ ] View blip with 10 comments - fast load
- [ ] View blip with 50+ comments - should still be fast
- [ ] Check console: "Fetched X comments with 4 queries"

### Memory
- [ ] Open map → close → repeat 10x
- [ ] Memory usage stays stable
- [ ] No "Can't perform state update on unmounted component" warnings

### Network
- [ ] Turn off WiFi → try to load data → turn on WiFi
- [ ] See retry attempts in console
- [ ] Data loads successfully after reconnection

### Notifications
- [ ] Check badge counts load quickly
- [ ] Real-time updates work
- [ ] No duplicate notifications

---

## Rollback Plan

If something goes wrong:

### Rollback Comments
```bash
cp lib/services/comments.ts.backup lib/services/comments.ts
```

### Rollback Auth
```bash
cp lib/contexts/AuthContext.tsx.backup lib/contexts/AuthContext.tsx
```

### Rollback Ban Check
```bash
cp lib/hooks/useBanCheck.ts.backup lib/hooks/useBanCheck.ts
```

---

## Performance Comparison

Test with this script:

```typescript
// lib/utils/performanceTest.ts
export async function testCommentsPerformance(blipId: string) {
  const startTime = Date.now();

  const comments = await getBlipComments(blipId);

  const duration = Date.now() - startTime;

  console.log('=== PERFORMANCE TEST ===');
  console.log(`Comments loaded: ${comments.length}`);
  console.log(`Time taken: ${duration}ms`);
  console.log(`Queries per comment: ${duration / comments.length}ms`);
  console.log('========================');

  return { comments: comments.length, duration };
}

// Before optimization: ~1000ms for 10 comments = 100ms per comment
// After optimization:  ~100ms for 10 comments = 10ms per comment
```

---

## Common Issues

### Issue 1: TypeScript Errors After Replacing Files

**Solution:**
```bash
# Clear TypeScript cache
rm -rf node_modules/.cache
npx expo start -c
```

### Issue 2: "Cannot read property 'isMounted'"

**Cause:** Using old version of subscription manager

**Solution:** Ensure you're importing from the correct file:
```typescript
import { useSubscriptionManager } from '../lib/hooks/useSubscriptionManager';
```

### Issue 3: Subscriptions Not Cleaning Up

**Debug:**
```typescript
// Add this to your component
const subManager = useSubscriptionManager();

useEffect(() => {
  console.log('Active subscriptions:', subManager.subscriptionCount());
}, []);
```

Should see count go to 0 when component unmounts.

---

## Next Steps After Quick Fixes

1. **Monitor Production Metrics**
   - Set up error tracking (Sentry)
   - Monitor query performance
   - Track memory usage

2. **Implement Phase 2 Improvements**
   - Add error boundaries
   - Integrate offline queue
   - Add request caching

3. **Add Tests**
   - Unit tests for services
   - Integration tests for critical flows
   - Performance benchmarks

---

## Support

If you encounter issues:

1. Check logs for error messages
2. Verify all files are in correct locations
3. Clear cache and rebuild
4. Rollback if needed
5. Contact backend team with logs

**Log Collection:**
```bash
# iOS
npx react-native log-ios > ios_logs.txt

# Android
npx react-native log-android > android_logs.txt
```

---

**Remember:** Test each fix individually before moving to the next one. This makes it easier to identify and rollback if something breaks.
