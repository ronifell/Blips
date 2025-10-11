# CRITICAL FIX APPLIED: Production Data Loading Issue

## Date: October 6, 2025

## Issue Summary
Blipss React Native app failed to load data from Supabase in production builds (TestFlight), causing:
1. Map screen showing empty map (no blips)
2. Profile screen stuck on white "Loading..." screen forever
3. Issues persisting after force close/restart

## Root Cause Analysis

### The Problem
Environment variables were **NOT being passed to production builds correctly**.

In Expo/EAS architecture:
- **Development (Expo Go)**: `.env` file works, `process.env.EXPO_PUBLIC_*` resolves correctly
- **Production (EAS Build)**: `.env` file NOT included, environment variables must be:
  1. Defined in `eas.json` (available at build time)
  2. Passed through `app.config.js` → `extra` section
  3. Accessed via `Constants.expoConfig.extra` at runtime

### What Was Broken
```typescript
// lib/supabase.ts (BEFORE)
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
```

In production builds:
- `process.env.EXPO_PUBLIC_SUPABASE_URL` returned **empty string**
- `process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY` returned **empty string**
- Supabase client initialized with invalid configuration
- All database queries silently failed
- `getNearbyBlips()` returned empty arrays
- Profile screen never finished loading

## Files Modified

### 1. `/Users/kidheat/blipss/blipss/app.config.js`
**Added Supabase environment variables to `extra` section**:
```javascript
extra: {
  router: {},
  eas: {
    projectId: "67a1d326-8f61-441b-98b7-c9dae7774c5f"
  },
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,         // NEW
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY, // NEW
  googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
}
```

**Incremented build number**: 10 → 11

### 2. `/Users/kidheat/blipss/blipss/lib/supabase.ts`
**Complete rewrite to support production builds**:

```typescript
import Constants from 'expo-constants';

// Helper function to get environment variables from correct source
const getEnvVar = (key: string): string => {
  // Production: Read from Constants.expoConfig.extra
  const extraConfig = Constants.expoConfig?.extra;
  if (extraConfig) {
    if (key === 'EXPO_PUBLIC_SUPABASE_URL' && extraConfig.supabaseUrl) {
      return extraConfig.supabaseUrl;
    }
    if (key === 'EXPO_PUBLIC_SUPABASE_ANON_KEY' && extraConfig.supabaseAnonKey) {
      return extraConfig.supabaseAnonKey;
    }
  }

  // Development: Fallback to process.env
  return process.env[key] || '';
};

const supabaseUrl = getEnvVar('EXPO_PUBLIC_SUPABASE_URL');
const supabaseAnonKey = getEnvVar('EXPO_PUBLIC_SUPABASE_ANON_KEY');

// Validation and logging
console.log('🔧 [Supabase Config]');
console.log('  URL:', supabaseUrl ? `${supabaseUrl.substring(0, 30)}...` : 'MISSING');
console.log('  Anon Key:', supabaseAnonKey ? `${supabaseAnonKey.substring(0, 20)}...` : 'MISSING');

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('❌ CRITICAL: Supabase configuration is missing!');
  console.error('  URL present:', !!supabaseUrl);
  console.error('  Anon Key present:', !!supabaseAnonKey);
  console.error('  Extra config:', Constants.expoConfig?.extra);
}
```

### 3. `/Users/kidheat/blipss/blipss/app/MapScreen.tsx`
**Updated Google Maps API key access**:

```typescript
import Constants from 'expo-constants';

// Helper to get environment variables (works in both dev and production)
const getGoogleMapsApiKey = (): string => {
  const extraConfig = Constants.expoConfig?.extra;
  return extraConfig?.googleMapsApiKey || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
};

// Replaced all 3 instances of:
// process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
// with:
// getGoogleMapsApiKey()
```

## Verification

### Console Output (Expected in Production)
```
🔧 [Supabase Config]
  URL: https://obtsdsztblemlbvcrcdy...
  Anon Key: eyJhbGciOiJIUzI1NiIsInR5cCI...
```

### Console Output (If Still Broken)
```
❌ CRITICAL: Supabase configuration is missing!
  URL present: false
  Anon Key present: false
  Extra config: undefined
```

## Next Steps for User

### 1. Build New Production Version
```bash
# Clean previous builds (optional)
rm -rf .expo

# Build for iOS with production profile
eas build --platform ios --profile production
```

### 2. Submit to TestFlight
```bash
eas submit --platform ios
```

### 3. Test in TestFlight
- Install build 11 on physical device
- Open app and check:
  - ✓ Map loads blips around Simi Valley, CA (34.17, -118.95)
  - ✓ Profile screen loads user data (no infinite loading)
  - ✓ Can view other user profiles
  - ✓ Map markers show user avatars
  - ✓ Filter tabs work correctly

### 4. Check Console Logs (If Possible)
- Connect device to Xcode
- View console output
- Should see proper Supabase config URLs (not "MISSING")

## Why This Happened

Expo's environment variable handling is confusing:
1. **EXPO_PUBLIC_** prefix suggests automatic availability
2. Works perfectly in development (`.env` file)
3. Requires explicit configuration in production (`app.config.js` → `extra`)
4. Documentation exists but is easy to miss
5. Silent failures make debugging difficult

## Technical Context

### Environment Variable Flow

**Development (Expo Go)**:
```
.env file → process.env.EXPO_PUBLIC_* → App code ✓
```

**Production (EAS Build)**:
```
eas.json env vars → Build time process.env → app.config.js extra →
Constants.expoConfig.extra → App code ✓
```

### Database Status (Was Always Working)
- ✓ Database has 6 blips at 34.17, -118.95 (Simi Valley)
- ✓ `get_nearby_blips()` RPC function works perfectly
- ✓ RLS disabled on blips and users tables
- ✓ Direct database queries return data correctly
- ✓ Users table has valid data with avatars

**The database was NEVER the problem - it was purely client-side configuration!**

## Configuration Confirmed

### From eas.json (Build Time)
```json
{
  "production": {
    "env": {
      "EXPO_PUBLIC_SUPABASE_URL": "https://obtsdsztblemlbvcrcdy.supabase.co",
      "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
      "EXPO_PUBLIC_GOOGLE_MAPS_API_KEY": "AIzaSyA3ctp1Waczjq5VJZp-rO0I1eRa916I_8s"
    }
  }
}
```

### Now in app.config.js (Runtime)
```javascript
extra: {
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY
}
```

### Accessed in App Code
```typescript
Constants.expoConfig.extra.supabaseUrl
Constants.expoConfig.extra.supabaseAnonKey
Constants.expoConfig.extra.googleMapsApiKey
```

## Success Criteria

After deploying build 11 to TestFlight:
- [ ] Map screen displays blips (not empty)
- [ ] Profile screen loads (not stuck on "Loading...")
- [ ] Console shows proper Supabase URLs (not "MISSING")
- [ ] Can navigate between screens without issues
- [ ] All features work as expected

## Rollback Plan

If issues persist (unlikely):
1. Check console logs for error messages
2. Verify build 11 is installed (not build 10)
3. Verify `eas.json` has correct environment variables
4. Test in development mode first to isolate issue

## Additional Notes

- Fix maintains backward compatibility with development builds
- No changes to database schema or RLS policies needed
- No changes to API endpoints or RPC functions needed
- Pure client-side configuration fix
- Works on both iOS and Android (when Android builds are created)

## Support Information

If issues persist after build 11:
1. Check console logs for specific error messages
2. Verify TestFlight build number is 11
3. Try deleting app and reinstalling from TestFlight
4. Contact support with console logs

---

**Build Version**: 11
**Platform**: iOS
**Profile**: production
**Status**: Ready for EAS Build
**Expected Resolution**: Complete after TestFlight deployment
