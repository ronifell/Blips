# Blipss Native/Expo Review - Comprehensive Analysis

**Review Date:** 2025-10-12
**Expo SDK Version:** 54.0.13
**React Native Version:** 0.81.4

---

## Executive Summary

Your Blipss app shows strong implementation of Expo native modules with good attention to permissions and cleanup. However, there are several critical issues and optimization opportunities that need attention, particularly around:

1. **Location tracking efficiency** (major battery drain concerns)
2. **Missing cleanup in some useEffect hooks**
3. **Permission request timing issues**
4. **Platform-specific edge cases**
5. **Memory management in video/camera components**

---

## 1. PERMISSION HANDLING ⚠️

### ✅ Good Practices Found

1. **app.config.js** - Well-configured permission strings
   - iOS Info.plist keys properly set with user-friendly descriptions
   - Android permissions array comprehensive
   - All required permissions declared

```javascript
// File: /Users/kidheat/blipss/blipss/app.config.js (lines 48-76)
infoPlist: {
  NSCameraUsageDescription: "Blipss needs camera access to record videos.",
  NSMicrophoneUsageDescription: "Blipss needs microphone access to record audio.",
  NSLocationWhenInUseUsageDescription: "Blipss uses your location to show nearby blips.",
  // ... etc
}
```

2. **Permission checks before usage** - Consistently checking permissions
   - Camera permissions in record.tsx (line 71-74)
   - Location permissions in MapScreen.tsx (line 470-475)

### 🔴 Critical Issues

#### Issue 1.1: Automatic Permission Request on Mount (record.tsx)
**Location:** `/Users/kidheat/blipss/blipss/app/blip/record.tsx` (lines 35-64)

**Problem:**
```typescript
useEffect(() => {
  (async () => {
    if (!permission?.granted) {
      await requestPermission();  // ❌ Requests immediately on mount
    }
  })();
}, []);
```

**Why it's bad:**
- Requests permissions immediately when component mounts
- No user context or explanation before the permission prompt
- Violates iOS Human Interface Guidelines (should request "just-in-time")
- Can lead to permission denial if user is surprised

**Recommendation:**
```typescript
// Only request when user tries to start recording
const startRecording = async () => {
  if (!permission?.granted) {
    const { granted } = await requestPermission();
    if (!granted) {
      Alert.alert(
        'Camera Permission Required',
        'Please allow camera access to record videos. You can change this in Settings.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() }
        ]
      );
      return;
    }
  }
  // ... rest of recording logic
};
```

#### Issue 1.2: Missing Permission Rationale
**Location:** Multiple files

**Problem:** No pre-permission explanations showing users WHY permissions are needed before asking.

**Recommendation:** Add a Modal/Alert before requesting permissions:
```typescript
const requestCameraWithRationale = async () => {
  Alert.alert(
    'Camera Access Needed',
    'Blipss needs access to your camera to record video blips. Your videos are only shared according to your privacy settings.',
    [
      { text: 'Not Now', style: 'cancel' },
      {
        text: 'Allow',
        onPress: async () => {
          const { granted } = await requestPermission();
          // handle result
        }
      }
    ]
  );
};
```

#### Issue 1.3: No Handling of "Never Ask Again" State (Android)
**Problem:** On Android, if user denies permission twice, OS won't show permission dialog again. No handling for this state.

**Recommendation:**
```typescript
const handlePermissionDenied = async () => {
  const { canAskAgain } = await Camera.requestCameraPermissionsAsync();

  if (!canAskAgain) {
    Alert.alert(
      'Permission Required',
      'Camera permission was denied. Please enable it in Settings.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings() }
      ]
    );
  }
};
```

---

## 2. EXPO-CAMERA USAGE 🎥

### ✅ Good Practices

1. **Proper ref usage** (record.tsx line 27, 110)
2. **Video recording with maxDuration** (line 110-113)
3. **File cleanup after upload** (line 359)

### ⚠️ Issues Found

#### Issue 2.1: No Cleanup of CameraView on Unmount
**Location:** `/Users/kidheat/blipss/blipss/app/blip/record.tsx` (lines 214-232)

**Current Code:**
```typescript
useEffect(() => {
  return () => {
    if (isRecordingRef.current) {
      stopRecording();
    }
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.unloadAsync().catch(() => {});
    }
  };
}, []);
```

**Problem:** No explicit camera release. While expo-camera auto-releases on unmount, better to be explicit.

**Recommendation:**
```typescript
useEffect(() => {
  return () => {
    // Stop recording if active
    if (isRecordingRef.current && cameraRef.current) {
      cameraRef.current.stopRecording().catch(() => {});
    }

    // Clear intervals
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Unload video preview
    if (videoRef.current) {
      videoRef.current.unloadAsync().catch(() => {});
    }
  };
}, []);
```

#### Issue 2.2: Deprecated FileSystem API
**Location:** `/Users/kidheat/blipss/blipss/app/blip/record.tsx` (line 7)

**Problem:**
```typescript
import * as FileSystem from 'expo-file-system/legacy';  // ❌ Using legacy API
```

**Recommendation:** Migrate to non-legacy FileSystem API:
```typescript
import * as FileSystem from 'expo-file-system';

// Replace usage at line 84-86
const freeSpace = await FileSystem.getFreeDiskStorageAsync();
```

#### Issue 2.3: Insufficient Error Handling for Recording
**Location:** record.tsx (lines 120-157)

**Problem:** Generic error handling doesn't cover all camera failure modes (no storage, codec errors, camera busy, etc.)

**Current:**
```typescript
catch (error) {
  // Generic error handling with string matching
}
```

**Recommendation:** Add specific error types:
```typescript
catch (error) {
  if (error.code === 'E_CAMERA_UNAVAILABLE') {
    Alert.alert('Camera Busy', 'Camera is being used by another app.');
  } else if (error.code === 'E_RECORDING_FAILED') {
    Alert.alert('Recording Failed', 'Failed to save video. Check storage space.');
  } else if (error.message.includes('audio')) {
    Alert.alert('Microphone Required', 'Please enable microphone access in Settings.');
  } else {
    // Generic fallback
  }
}
```

---

## 3. EXPO-AV (VIDEO PLAYBACK) 🎬

### ✅ Good Practices

1. **Proper unloadAsync in cleanup** (record.tsx line 229, viewer.tsx line 203)
2. **Using pauseAsync before navigation** (record.tsx line 276)
3. **Video ref proper typing** (viewer.tsx line 19)

### 🔴 Critical Issues

#### Issue 3.1: Video Not Paused in Background (iOS)
**Location:** `/Users/kidheat/blipss/blipss/app/blip/viewer.tsx` (lines 214-226)

**Current Code:**
```typescript
useFocusEffect(
  React.useCallback(() => {
    return () => {
      if (videoRef.current) {
        videoRef.current.pauseAsync().catch(() => {});
      }
    };
  }, [])
);
```

**Problem:** Only handles screen blur, not app backgrounding. On iOS, videos continue playing in background, draining battery.

**Recommendation:**
```typescript
import { AppState } from 'react-native';

useEffect(() => {
  const subscription = AppState.addEventListener('change', (nextAppState) => {
    if (nextAppState === 'background' || nextAppState === 'inactive') {
      videoRef.current?.pauseAsync().catch(() => {});
    }
  });

  return () => {
    subscription.remove();
  };
}, []);
```

#### Issue 3.2: No Error Handling for Video Load Failures
**Location:** viewer.tsx (line 514-522)

**Current:**
```typescript
<Video
  ref={videoRef}
  source={{ uri: signedVideoUrl }}
  // ... no onError or onLoadError
/>
```

**Recommendation:**
```typescript
<Video
  ref={videoRef}
  source={{ uri: signedVideoUrl }}
  onError={(error) => {
    logger.error('Video playback error:', error);
    Alert.alert('Playback Error', 'Failed to play video. Please try again.');
  }}
  onLoadError={(error) => {
    logger.error('Video load error:', error);
    setLoadError('Failed to load video');
  }}
/>
```

#### Issue 3.3: Memory Leak - Video Not Unloaded in All Paths
**Location:** profile/[userId].tsx (lines 52-68)

**Problem:** Video unload is in try-catch but component may unmount before catch executes.

**Recommendation:**
```typescript
const videoRef = useRef<Video>(null);
const isMountedRef = useRef(true);

useEffect(() => {
  isMountedRef.current = true;

  return () => {
    isMountedRef.current = false;
    // Force unload even if component unmounts abruptly
    videoRef.current?.unloadAsync().catch(() => {});
  };
}, []);
```

---

## 4. EXPO-LOCATION 📍

### 🔴 CRITICAL ISSUES - Battery Drain

#### Issue 4.1: Extremely Aggressive Location Tracking (MapScreen.tsx)
**Location:** `/Users/kidheat/blipss/blipss/app/MapScreen.tsx` (lines 542-588)

**Current Code:**
```typescript
locationSubscription = await Location.watchPositionAsync(
  {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 10000,      // ⚠️ Every 10 seconds
    distanceInterval: 50,     // ⚠️ Every 50 meters
  },
  (newPosition) => {
    // Heavy calculation on every update
    setLocation(updatedLocation);

    // Recalculates ALL blip distances on every update
    setBlips(currentBlips => {
      return currentBlips.map(blip => {
        // Haversine calculation for EVERY blip
      });
    });
  }
);
```

**Problems:**
1. **Updates every 10 seconds** - far too frequent for a map view
2. **Recalculates distances for ALL blips on every update** - O(n) operation every 10s
3. **No debouncing** - causes excessive re-renders
4. **High accuracy even when user is stationary** - drains battery

**Impact:** This will significantly drain battery, especially with many blips loaded.

**Recommendation:**
```typescript
locationSubscription = await Location.watchPositionAsync(
  {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 30000,      // ✅ Every 30 seconds (was 10s)
    distanceInterval: 100,    // ✅ Every 100 meters (was 50m)
  },
  (newPosition) => {
    // Only update if significant movement (additional check)
    const lastLat = location?.latitude || 0;
    const lastLng = location?.longitude || 0;
    const movement = calculateDistance(
      lastLat, lastLng,
      newPosition.coords.latitude,
      newPosition.coords.longitude
    );

    if (movement < 20) return; // ✅ Ignore movements < 20m

    setLocation({
      latitude: newPosition.coords.latitude,
      longitude: newPosition.coords.longitude,
      latitudeDelta: 0.01,
      longitudeDelta: 0.01,
    });

    // ✅ Debounce distance recalculations
    if (distanceUpdateTimeoutRef.current) {
      clearTimeout(distanceUpdateTimeoutRef.current);
    }

    distanceUpdateTimeoutRef.current = setTimeout(() => {
      updateBlipDistances(newPosition.coords);
    }, 2000);
  }
);
```

#### Issue 4.2: Location Tracking in Viewer (Even More Aggressive)
**Location:** `/Users/kidheat/blipss/blipss/app/blip/viewer.tsx` (lines 146-188)

**Current Code:**
```typescript
locationSubscription = await Location.watchPositionAsync(
  {
    accuracy: Location.Accuracy.Balanced,
    timeInterval: 5000,      // ❌❌ Every 5 seconds!
    distanceInterval: 10,    // ❌❌ Every 10 meters!
  },
  (newPosition) => {
    // Calculates distance on EVERY update
    // Shows alert if user moves away
  }
);
```

**Problem:** Even MORE aggressive than MapScreen. Updates every 5 seconds and 10 meters.

**Recommendation:**
```typescript
locationSubscription = await Location.watchPositionAsync(
  {
    accuracy: Location.Accuracy.Low,     // ✅ Low accuracy sufficient for 100ft check
    timeInterval: 15000,                 // ✅ Every 15 seconds (was 5s)
    distanceInterval: 30,                // ✅ Every 30 meters (was 10m)
  },
  (newPosition) => {
    // Only check distance, don't trigger other updates
    const distance = calculateDistance(/* ... */);
    const updatedFeet = Math.round(distance * 3.28084);

    if (updatedFeet > 100 && !hasShownTooFarAlert) {
      // Show alert and pause video
      videoRef.current?.pauseAsync();
      setCanView(false);
      setHasShownTooFarAlert(true);
      Alert.alert(/* ... */);
    }
  }
);
```

#### Issue 4.3: Location Subscriptions Not Cleaned Up Properly
**Location:** Multiple files

**Problem:** While you have cleanup, there's a race condition where subscription might not be set yet when cleanup runs.

**Recommendation:**
```typescript
useEffect(() => {
  let isMounted = true;
  let locationSubscription: Location.LocationSubscription | null = null;

  const setup = async () => {
    // ... setup code
    if (isMounted) {
      locationSubscription = await Location.watchPositionAsync(/* ... */);
    }
  };

  setup();

  return () => {
    isMounted = false;
    if (locationSubscription) {
      locationSubscription.remove();
    }
  };
}, []);
```

#### Issue 4.4: Permission Check Without Error Handling
**Location:** lib/utils/location.ts (lines 42-48)

**Current:**
```typescript
const { status } = await Location.getForegroundPermissionsAsync();
if (status !== 'granted') {
  logger.warn('Location permission not granted');
  return false;
}
```

**Problem:** Silently returns false. Calling code doesn't know if permission was denied vs. an error occurred.

**Recommendation:**
```typescript
export async function isUserAtLocation(
  targetLat: number,
  targetLon: number,
  radiusMeters: number = 100
): Promise<{ allowed: boolean; reason?: string }> {
  try {
    const { status } = await Location.getForegroundPermissionsAsync();

    if (status !== 'granted') {
      return { allowed: false, reason: 'permission_denied' };
    }

    const location = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.High,
    });

    const distance = calculateDistance(/* ... */);
    return {
      allowed: distance <= radiusMeters,
      reason: distance > radiusMeters ? 'too_far' : undefined
    };
  } catch (error) {
    return { allowed: false, reason: 'error' };
  }
}
```

---

## 5. EXPO-NOTIFICATIONS 🔔

### ✅ Good Practices

1. **Proper notification handler configuration** (notifications.ts lines 9-17)
2. **Android notification channel setup** (lines 28-35)
3. **Device check before registration** (line 37)

### ⚠️ Issues Found

#### Issue 5.1: Notification Registration Blocks Auth Flow
**Location:** `/Users/kidheat/blipss/blipss/lib/services/notifications.ts` (lines 22-82)

**Current:**
```typescript
export async function registerForPushNotificationsAsync(userId: string): Promise<string | null> {
  // CRITICAL FIX: Run notification registration in background - don't block auth flow
  setTimeout(async () => {
    // ... entire registration in setTimeout
  }, 0);

  return null;  // Always returns null immediately
}
```

**Problem:** Good idea to not block, but setTimeout(async) is an anti-pattern. The Promise resolves immediately before registration completes.

**Recommendation:**
```typescript
// Option 1: Make it truly non-blocking
export function registerForPushNotificationsInBackground(userId: string): void {
  // Don't return a Promise at all
  (async () => {
    try {
      // ... registration logic
    } catch (error) {
      logger.error('Background notification registration failed:', error);
    }
  })();
}

// Option 2: Return a Promise but make it clear it's async
export async function registerForPushNotificationsAsync(
  userId: string
): Promise<{ token: string | null; error?: Error }> {
  try {
    // ... registration logic
    return { token };
  } catch (error) {
    return { token: null, error };
  }
}
```

#### Issue 5.2: No Notification Cleanup in useNotificationListener
**Location:** `/Users/kidheat/blipss/blipss/lib/hooks/useNotificationListener.ts` (lines 17-114)

**Problem:** Real-time subscription setup, but no cleanup function returned from useEffect.

**Current:**
```typescript
useEffect(() => {
  if (!user) return;

  const setupSubscriptions = async () => {
    const likesSubscription = supabase.channel('blip_likes_notifications')
      .on(/* ... */)
      .subscribe();

    // ❌ Return inside async function, not from useEffect
    return () => {
      likesSubscription.unsubscribe();
      followersSubscription.unsubscribe();
    };
  };

  setupSubscriptions();
}, [user]);
```

**Recommendation:**
```typescript
useEffect(() => {
  if (!user) return;

  let likesSubscription: RealtimeChannel | null = null;
  let followersSubscription: RealtimeChannel | null = null;

  const setupSubscriptions = async () => {
    const blipIds = await getUserBlipIds();
    if (blipIds.length === 0) return;

    likesSubscription = supabase
      .channel('blip_likes_notifications')
      .on(/* ... */)
      .subscribe();

    followersSubscription = supabase
      .channel('followers_notifications')
      .on(/* ... */)
      .subscribe();
  };

  setupSubscriptions();

  // ✅ Cleanup function at useEffect level
  return () => {
    likesSubscription?.unsubscribe();
    followersSubscription?.unsubscribe();
  };
}, [user]);
```

---

## 6. EXPO-ROUTER NAVIGATION 🧭

### ✅ Good Practices

1. **Proper Stack layout** (_layout.tsx)
2. **AuthProvider wrapping navigation** (_layout.tsx line 21)
3. **ErrorBoundary implementation** (_layout.tsx line 20)

### ⚠️ Minor Issues

#### Issue 6.1: No Loading State Between Routes
**Problem:** When navigating with heavy screens (MapScreen with many blips), there's no loading indicator.

**Recommendation:** Add loading states in _layout or individual screens:
```typescript
import { useSegments } from 'expo-router';

function RootLayoutNav() {
  const segments = useSegments();
  const [isTransitioning, setIsTransitioning] = useState(false);

  // Show loading when segments change
  useEffect(() => {
    setIsTransitioning(true);
    const timeout = setTimeout(() => setIsTransitioning(false), 300);
    return () => clearTimeout(timeout);
  }, [segments]);

  return (
    <>
      <Stack screenOptions={{ headerShown: false }} />
      {isTransitioning && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator />
        </View>
      )}
    </>
  );
}
```

---

## 7. PLATFORM-SPECIFIC CODE 📱

### ✅ Good Practices

1. **Platform-specific ActionSheet** (viewer.tsx lines 303-340)
2. **Platform-specific KeyboardAvoidingView** (viewer.tsx line 634, CommentsBottomSheet.tsx line 418)

### ⚠️ Issues Found

#### Issue 7.1: Edge-to-Edge Mode Not Handled on Android
**Location:** app.config.js (line 82)

**Current:**
```javascript
edgeToEdgeEnabled: true,  // ✅ Enabled but no SafeAreaView usage
```

**Problem:** While edgeToEdgeEnabled is true, not all screens use SafeAreaView or insets properly.

**Recommendation:**
```typescript
// In MapScreen and other full-screen views
import { useSafeAreaInsets } from 'react-native-safe-area-context';

function MapScreen() {
  const insets = useSafeAreaInsets();

  return (
    <View style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
      {/* content */}
    </View>
  );
}
```

#### Issue 7.2: Haptics Not Disabled for Unsupported Devices
**Location:** Multiple files (record.tsx, viewer.tsx, MapScreen.tsx)

**Current Pattern:**
```typescript
try {
  await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
} catch (error) {
  // Haptics may not be available on all devices
}
```

**Problem:** Try-catch on every haptic call is inefficient. Better to check once.

**Recommendation:**
```typescript
// lib/utils/haptics.ts
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let hapticsAvailable: boolean | null = null;

async function checkHapticsSupport(): Promise<boolean> {
  if (hapticsAvailable !== null) return hapticsAvailable;

  try {
    await Haptics.selectionAsync();
    hapticsAvailable = true;
  } catch {
    hapticsAvailable = false;
  }

  return hapticsAvailable;
}

export async function triggerImpact(style: Haptics.ImpactFeedbackStyle) {
  if (!(await checkHapticsSupport())) return;
  await Haptics.impactAsync(style).catch(() => {});
}
```

---

## 8. NATIVE MODULE CONFIGURATION ⚙️

### ✅ Good Practices

1. **Environment variable validation** (app.config.js lines 7-19)
2. **Proper plugin configuration** (app.config.js lines 89-111)
3. **EAS project ID configured** (line 116)

### ⚠️ Issues Found

#### Issue 8.1: New Architecture Enabled Without Testing
**Location:** app.config.js (line 35)

```javascript
newArchEnabled: true,  // ⚠️ Might cause issues with some modules
```

**Problem:** React Native's New Architecture (Fabric/TurboModules) is still experimental. Not all Expo modules fully support it yet.

**Recommendation:**
```javascript
newArchEnabled: false,  // Keep disabled until all modules are verified compatible
```

Or test thoroughly with New Architecture enabled and add this to your testing checklist.

#### Issue 8.2: Missing Background Location Configuration (for future)
**Location:** app.config.js

**Current:** Only foreground location permission configured.

**For Future (if you add background tracking):**
```javascript
ios: {
  infoPlist: {
    NSLocationWhenInUseUsageDescription: "...",
    // Add for background location:
    NSLocationAlwaysUsageDescription: "Blipss can track your location in the background to notify you of nearby blips.",
    NSLocationAlwaysAndWhenInUseUsageDescription: "Blipss can track your location to notify you of nearby blips.",
    UIBackgroundModes: ["location"]
  }
}
```

---

## 9. MEMORY MANAGEMENT 💾

### 🔴 Critical Issues

#### Issue 9.1: ClusterMarker Animation Not Cleaned Up
**Location:** `/Users/kidheat/blipss/blipss/app/MapScreen.tsx` (lines 30-52)

**Current:**
```typescript
useEffect(() => {
  isMountedRef.current = true;

  const animation = Animated.spring(scaleAnim, {
    toValue: 1,
    tension: 100,
    friction: 8,
    useNativeDriver: true,
  });
  animation.start();

  loadAvatars();

  return () => {
    isMountedRef.current = false;
    animation.stop();  // ✅ Good!
    scaleAnim.setValue(0);  // ✅ Good!
  };
}, [blips]);  // ❌ Depends on blips array
```

**Problem:** useEffect depends on `blips` array, which changes frequently. This creates/destroys animations unnecessarily.

**Recommendation:**
```typescript
useEffect(() => {
  isMountedRef.current = true;

  const animation = Animated.spring(scaleAnim, {
    toValue: 1,
    tension: 100,
    friction: 8,
    useNativeDriver: true,
  });
  animation.start();

  return () => {
    isMountedRef.current = false;
    animation.stop();
    scaleAnim.setValue(0);
  };
}, []); // ✅ Only run once on mount

// Separate effect for loading avatars
useEffect(() => {
  loadAvatars();
}, [blips]);
```

#### Issue 9.2: Map Region Debounce Timeout Not Cleared
**Location:** MapScreen.tsx (lines 1321-1333)

**Current:**
```typescript
onRegionChangeComplete={(region) => {
  setMapRegion(region);

  if (mapRegionDebounceRef.current) {
    clearTimeout(mapRegionDebounceRef.current);
  }

  mapRegionDebounceRef.current = setTimeout(() => {
    fetchNearbyBlips(region.latitude, region.longitude);
  }, 1000);
}}
```

**Problem:** Timeout is cleared in cleanup (line 602) but could leak if component unmounts between setting and clearing.

**Recommendation:** Already handled in cleanup (line 600-604). Good!

#### Issue 9.3: Supabase Realtime Subscriptions Not Fully Cleaned
**Location:** MapScreen.tsx (lines 636-762)

**Current:**
```typescript
useEffect(() => {
  if (!user) return;

  const setupSubscriptions = async () => {
    // ... setup
    return () => {
      likesChannel.unsubscribe();  // ❌ Returned from async function
    };
  };

  setupSubscriptions();
}, [user]);
```

**Problem:** Same issue as in useNotificationListener - cleanup function returned from async function, not useEffect.

**Recommendation:** Store channel references at useEffect scope level (see Issue 5.2 fix).

---

## 10. OPTIMIZATION OPPORTUNITIES 🚀

### Performance Improvements

#### Optimization 10.1: Memoize Expensive Calculations in MapScreen

**Location:** MapScreen.tsx (lines 1100-1132)

**Current:**
```typescript
const filteredBlips = useMemo(() => {
  // Filter logic
}, [blips, activeFilter, filterUserId, user, friendIds, followingIds]);
```

**Good:** Using useMemo. **Better:** Reduce dependencies.

**Recommendation:**
```typescript
// Separate filter logic
const getFilteredBlips = useCallback((
  allBlips: BlipWithDistance[],
  filter: FilterTab,
  userId?: string
) => {
  // Pure function, no external dependencies
}, []);

const filteredBlips = useMemo(
  () => getFilteredBlips(blips, activeFilter, filterUserId),
  [blips, activeFilter, filterUserId]  // Reduced dependencies
);
```

#### Optimization 10.2: Virtualize Cluster Modal List

**Location:** MapScreen.tsx (lines 1695-1727)

**Current:**
```typescript
<FlatList
  data={sortedBlips}
  renderItem={({ item }) => <ClusterBlipItem ... />}
  removeClippedSubviews={true}  // ✅ Good!
  maxToRenderPerBatch={8}
  windowSize={5}
  initialNumToRender={10}
/>
```

**Already optimized!** Good job with FlatList performance props.

#### Optimization 10.3: Lazy Load User Avatars in Clusters

**Location:** MapScreen.tsx (lines 54-117)

**Current:** Loads avatars immediately when cluster appears.

**Recommendation:**
```typescript
// Only load avatars when cluster is opened (clicked)
const ClusterMarker = React.memo(({ count, blips, onPress }: Props) => {
  const [avatars, setAvatars] = useState<Avatar[]>([]);
  const [isExpanded, setIsExpanded] = useState(false);

  useEffect(() => {
    if (isExpanded) {
      loadAvatars();
    }
  }, [isExpanded]);

  return (
    <TouchableOpacity onPress={() => {
      setIsExpanded(true);
      onPress();
    }}>
      {/* Cluster bubble */}
    </TouchableOpacity>
  );
});
```

---

## 11. TESTING RECOMMENDATIONS 🧪

### Must Test Scenarios

1. **Permission Edge Cases:**
   - [ ] Deny camera permission → Deny location → Try to record
   - [ ] Grant permissions → Revoke in Settings → Return to app
   - [ ] Android "Never ask again" state
   - [ ] iOS "Ask Next Time" option

2. **Location Tracking:**
   - [ ] Battery usage over 1 hour with location tracking
   - [ ] Watch distance updates while viewing blip
   - [ ] Background location (when app backgrounded)
   - [ ] Location permission revoked while viewing

3. **Video Playback:**
   - [ ] Network error during video load
   - [ ] App backgrounded while video playing
   - [ ] Memory usage with multiple videos
   - [ ] Video orientation changes

4. **Camera Recording:**
   - [ ] Record with low storage (< 50MB)
   - [ ] Record at max duration (30s/45s)
   - [ ] Camera interruption (phone call)
   - [ ] Switch cameras during recording

5. **Platform-Specific:**
   - [ ] Android edge-to-edge on different Android versions
   - [ ] iOS Dynamic Island interaction
   - [ ] Haptics on devices without Taptic Engine
   - [ ] iOS app backgrounding rules (30 sec limit)

---

## 12. PRIORITY ACTION ITEMS 🎯

### CRITICAL (Fix Immediately)

1. **🔴 Fix location tracking battery drain** (Issues 4.1, 4.2)
   - Reduce tracking frequency from 5s/10s to 15s/30s
   - Lower accuracy where possible
   - Add movement threshold checks

2. **🔴 Fix notification subscription cleanup** (Issue 5.2)
   - Return cleanup function from useEffect, not async function

3. **🔴 Fix Supabase subscription cleanup in MapScreen** (Issue 9.3)
   - Same pattern as Issue 5.2

### HIGH (Fix This Week)

4. **🟠 Improve permission request UX** (Issue 1.1, 1.2, 1.3)
   - Add rationale before requesting
   - Request just-in-time, not on mount
   - Handle "Never ask again" state

5. **🟠 Add video playback error handling** (Issue 3.2)
   - Add onError and onLoadError handlers

6. **🟠 Fix video background playback** (Issue 3.1)
   - Add AppState listener to pause on background

### MEDIUM (Fix This Sprint)

7. **🟡 Migrate from legacy FileSystem** (Issue 2.2)
8. **🟡 Disable New Architecture** (Issue 8.1) - unless fully tested
9. **🟡 Optimize haptics checking** (Issue 7.2)
10. **🟡 Add SafeAreaView for edge-to-edge** (Issue 7.1)

### LOW (Backlog)

11. **⚪ Optimize cluster marker animations** (Issue 9.1)
12. **⚪ Add loading states between routes** (Issue 6.1)
13. **⚪ Lazy load cluster avatars** (Optimization 10.3)

---

## 13. RECOMMENDED CODE PATTERNS 📋

### Pattern 1: Safe useEffect Cleanup

```typescript
// ✅ GOOD - Handles async cleanup safely
useEffect(() => {
  let isMounted = true;
  let subscription: Subscription | null = null;

  const setup = async () => {
    const data = await fetchData();
    if (isMounted) {
      subscription = subscribeToUpdates(data);
    }
  };

  setup();

  return () => {
    isMounted = false;
    subscription?.cleanup();
  };
}, []);
```

### Pattern 2: Location Tracking Best Practices

```typescript
// ✅ GOOD - Efficient location tracking
const useLocationTracking = (enabled: boolean, accuracy: 'high' | 'low') => {
  const [location, setLocation] = useState<Location | null>(null);

  useEffect(() => {
    if (!enabled) return;

    let subscription: Location.LocationSubscription | null = null;

    const startTracking = async () => {
      const config = accuracy === 'high'
        ? {
            accuracy: Location.Accuracy.High,
            timeInterval: 10000,
            distanceInterval: 20,
          }
        : {
            accuracy: Location.Accuracy.Low,
            timeInterval: 30000,
            distanceInterval: 50,
          };

      subscription = await Location.watchPositionAsync(
        config,
        (newLocation) => {
          setLocation(newLocation);
        }
      );
    };

    startTracking();

    return () => {
      subscription?.remove();
    };
  }, [enabled, accuracy]);

  return location;
};
```

### Pattern 3: Permission Request with Rationale

```typescript
// ✅ GOOD - Permission request pattern
const requestPermissionWithRationale = async (
  permissionType: 'camera' | 'location',
  onGranted: () => void
) => {
  const rationales = {
    camera: {
      title: 'Camera Access',
      message: 'Blipss needs camera access to record video blips.',
    },
    location: {
      title: 'Location Access',
      message: 'Blipss uses your location to show nearby blips.',
    },
  };

  Alert.alert(
    rationales[permissionType].title,
    rationales[permissionType].message,
    [
      { text: 'Not Now', style: 'cancel' },
      {
        text: 'Allow',
        onPress: async () => {
          const { status } = permissionType === 'camera'
            ? await Camera.requestCameraPermissionsAsync()
            : await Location.requestForegroundPermissionsAsync();

          if (status === 'granted') {
            onGranted();
          } else {
            Alert.alert(
              'Permission Required',
              'Please enable this permission in Settings to use this feature.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Open Settings', onPress: () => Linking.openSettings() }
              ]
            );
          }
        },
      },
    ]
  );
};
```

---

## 14. SUMMARY SCORECARD 📊

| Category | Score | Status |
|----------|-------|--------|
| Permission Handling | 6/10 | ⚠️ Needs work |
| Camera (expo-camera) | 7/10 | ⚠️ Minor issues |
| Video (expo-av) | 6/10 | ⚠️ Memory leaks |
| Location (expo-location) | 3/10 | 🔴 Critical battery drain |
| Notifications | 7/10 | ⚠️ Cleanup issues |
| Navigation (expo-router) | 8/10 | ✅ Good |
| Platform-Specific Code | 7/10 | ⚠️ Minor gaps |
| Native Config | 8/10 | ✅ Good |
| Memory Management | 6/10 | ⚠️ Some leaks |
| Performance | 7/10 | ⚠️ Can optimize |

**Overall Score: 6.5/10**

**Overall Assessment:** Your app has a solid foundation with good use of Expo modules, but critical battery drain issues in location tracking and some memory management concerns need immediate attention. Permission UX can be significantly improved.

---

## 15. NEXT STEPS 🎬

1. **Immediate:**
   - Fix location tracking intervals (Issues 4.1, 4.2)
   - Fix subscription cleanups (Issues 5.2, 9.3)

2. **This Week:**
   - Improve permission request UX (Issues 1.1-1.3)
   - Add video error handling (Issue 3.2)

3. **This Sprint:**
   - Address remaining MEDIUM priority items
   - Run battery profiling tests

4. **Testing:**
   - Create test plan from Section 11
   - Test on both iOS and Android devices
   - Profile battery usage over extended period

---

**End of Review**

*Generated on 2025-10-12 for Blipss React Native App*
*Reviewer: Claude (Expo/React Native Specialist)*
