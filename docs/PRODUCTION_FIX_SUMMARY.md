# Production Data Loading Fix - Summary

## Problem Identified

The Blipss app was failing to load data from Supabase in production (TestFlight) builds, showing:
- Empty map with no blips
- Profile screen stuck on "Loading..." forever
- Both issues persisted after force closing/restarting

**Root Cause**: Environment variables were NOT being passed to production builds correctly.

## Technical Explanation

### How Environment Variables Work in Expo/EAS:

1. **Development (Expo Go)**:
   - `.env` file is loaded
   - `process.env.EXPO_PUBLIC_*` variables work correctly

2. **Production (EAS Build/TestFlight)**:
   - `.env` file is NOT included in the build
   - Environment variables from `eas.json` are available at **build time** via `process.env`
   - BUT these variables are NOT automatically available at **runtime** unless added to `app.config.js` → `extra` section
   - Must be accessed via `Constants.expoConfig.extra` from `expo-constants` package

### The Bug

`/Users/kidheat/blipss/blipss/lib/supabase.ts` was using:
```typescript
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
```

In production builds, `process.env` was returning **empty strings**, causing:
- Supabase client to be initialized with invalid configuration
- All database queries to silently fail
- `getNearbyBlips()` returning empty arrays
- Profile data failing to load

## Files Modified

### 1. `/Users/kidheat/blipss/blipss/app.config.js`
**Change**: Added Supabase environment variables to the `extra` section

```javascript
extra: {
  router: {},
  eas: {
    projectId: "67a1d326-8f61-441b-98b7-c9dae7774c5f"
  },
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,         // ADDED
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, // ADDED
  googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
}
```

### 2. `/Users/kidheat/blipss/blipss/lib/supabase.ts`
**Change**: Updated to read environment variables from `Constants.expoConfig.extra` with fallback

```typescript
import Constants from 'expo-constants';

const getEnvVar = (key: string): string => {
  // First try expo-constants extra config (production builds)
  const extraConfig = Constants.expoConfig?.extra;
  if (extraConfig) {
    if (key === 'EXPO_PUBLIC_SUPABASE_URL' && extraConfig.supabaseUrl) {
      return extraConfig.supabaseUrl;
    }
    if (key === 'EXPO_PUBLIC_SUPABASE_ANON_KEY' && extraConfig.supabaseAnonKey) {
      return extraConfig.supabaseAnonKey;
    }
  }

  // Fallback to process.env (development)
  return process.env[key] || '';
};

const supabaseUrl = getEnvVar('EXPO_PUBLIC_SUPABASE_URL');
const supabaseAnonKey = getEnvVar('EXPO_PUBLIC_SUPABASE_ANON_KEY');

// Added validation and logging
if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ CRITICAL: Supabase configuration is missing!');
}
```

### 3. `/Users/kidheat/blipss/blipss/app/MapScreen.tsx`
**Change**: Updated to use `Constants.expoConfig.extra` for Google Maps API key

```typescript
import Constants from 'expo-constants';

const getGoogleMapsApiKey = (): string => {
  const extraConfig = Constants.expoConfig?.extra;
  return extraConfig?.googleMapsApiKey || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
};
```

## Verification Steps

The fix includes console logging in `supabase.ts` that will show:
```
🔧 [Supabase Config]
  URL: https://obtsdsztblemlbvcr...
  Anon Key: eyJhbGciOiJIUzI1NiI...
```

If the configuration is missing, you'll see:
```
❌ CRITICAL: Supabase configuration is missing!
  URL present: false
  Anon Key present: false
```

## Next Steps

1. **Build new production version**:
   ```bash
   eas build --platform ios --profile production
   ```

2. **Submit to TestFlight**:
   ```bash
   eas submit --platform ios
   ```

3. **Test in TestFlight**:
   - Check console logs show proper Supabase configuration
   - Verify map loads blips around Simi Valley, CA (34.17, -118.95)
   - Verify profile screen loads user data and blips
   - Test with airplane mode ON to verify offline behavior

## Why This Happened

The confusion stems from Expo's environment variable handling:

- **EXPO_PUBLIC_** prefix suggests these variables should be automatically available
- In development, they ARE automatically available via `.env` file
- In production builds, they need explicit configuration in `app.config.js`
- This is documented in Expo's docs but easy to miss

## Additional Notes

- The database itself was always working correctly
- RLS was properly disabled
- The `get_nearby_blips()` RPC function works perfectly
- The issue was purely client-side configuration
- Development builds work fine because `.env` file is loaded

## Configuration Confirmed

Environment variables in `eas.json` production config:
- ✅ EXPO_PUBLIC_SUPABASE_URL: https://obtsdsztblemlbvcrcdy.supabase.co
- ✅ EXPO_PUBLIC_SUPABASE_ANON_KEY: (configured correctly)
- ✅ EXPO_PUBLIC_GOOGLE_MAPS_API_KEY: (configured correctly)

All variables are now properly passed through `app.config.js` → `extra` section and accessed via `Constants.expoConfig.extra` at runtime.
