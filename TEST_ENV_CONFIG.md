# Testing Environment Configuration

## How to Test the Fix

### 1. Local Testing (Development)

Run the app locally to ensure no regressions:

```bash
npx expo start
```

Open the app in Expo Go and check console logs for:
```
🔧 [Supabase Config]
  URL: https://obtsdsztblemlbvcr...
  Anon Key: eyJhbGciOiJIUzI1NiI...
```

### 2. Build Test (Production)

Create a new production build:

```bash
# Clean previous builds (optional)
rm -rf .expo

# Build for iOS
eas build --platform ios --profile production
```

Expected output during build:
- Environment variables from `eas.json` will be injected
- `app.config.js` will pass them to `extra` section
- Build should complete successfully

### 3. TestFlight Testing

After submitting to TestFlight:

1. **Install the new build** on physical device
2. **Open the app** and immediately check:
   - Does the map load?
   - Are blips visible around Simi Valley, CA?
   - Can you tap on profile and see user data?

3. **Check console logs** (if you have access via Xcode):
   ```
   🔧 [Supabase Config]
     URL: https://obtsdsztblemlbvcr...
     Anon Key: eyJhbGciOiJIUzI1NiI...
   ```

4. **Test specific features**:
   - Map screen loads blips ✓
   - Profile screen loads user data ✓
   - Can view other user profiles ✓
   - Can see blips on map ✓
   - Filter tabs work ✓

### 4. Verification Checklist

- [ ] Map shows blips (around 34.17, -118.95)
- [ ] Profile screen loads (not stuck on "Loading...")
- [ ] Can navigate to other profiles
- [ ] Can see user avatars on map markers
- [ ] Search functionality works
- [ ] Filter tabs work (Public, Followers, Friends, My Blips)
- [ ] Console shows proper Supabase config (not "MISSING")

## What Was Broken vs Fixed

### Before Fix
```
MapScreen: Shows empty map
Profile: Stuck on "Loading..." forever
Console: No errors (silent failure)
Supabase client: Initialized with empty strings
Database queries: Failed silently
```

### After Fix
```
MapScreen: Shows blips correctly
Profile: Loads user data and blips
Console: Shows proper config URLs
Supabase client: Properly initialized
Database queries: Work as expected
```

## Debugging Tips

If issues persist after the fix:

1. **Check build logs**:
   ```bash
   eas build:list
   eas build:view <build-id>
   ```

2. **Verify environment variables in eas.json**:
   ```json
   "production": {
     "env": {
       "EXPO_PUBLIC_SUPABASE_URL": "https://...",
       "EXPO_PUBLIC_SUPABASE_ANON_KEY": "eyJ..."
     }
   }
   ```

3. **Check app.config.js extra section**:
   ```javascript
   extra: {
     supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
     supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
     // ...
   }
   ```

4. **Test in development first**:
   - If it works in development but not production → environment variable issue
   - If it fails in both → database/code issue

## Common Issues

### Issue: "CRITICAL: Supabase configuration is missing"
**Solution**: Environment variables not in `app.config.js` extra section

### Issue: Map still empty in production
**Solution**: Rebuild app with `eas build` (incremented buildNumber to 11)

### Issue: Works in Expo Go but not TestFlight
**Solution**: This was the original issue - now fixed!

## Build Version

The fix is applied to:
- **Build Number**: 11 (incremented from 10)
- **Version**: 1.0.0
- **Platform**: iOS
- **Profile**: production

Make sure to install the latest build from TestFlight!
