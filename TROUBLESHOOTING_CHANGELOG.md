# Troubleshooting Changelog - Simulator Timeout Issue

**Date**: Session continuation (context limit reached)
**Issue**: iOS simulator showing timeout errors and missing profile pictures
**Status**: UNRESOLVED - Reverting to pre-admin-dashboard state

## Timeline of Events

1. **Working State**: Version 22 working perfectly on actual iPhone
2. **Cluster Redesign Implemented**: Successfully working in simulator
3. **Admin Dashboard Changes**: Simulator broke after these changes
4. **Current State**: Version 22 still works on phone, simulator has timeout issues

---

## All Code Changes Made During Troubleshooting

### 1. app.config.js
**File**: `/Users/kidheat/blipss/blipss/app.config.js`

**Changes**:
- Line 30: Build number changed `"22"` → `"23"` → `"22"`

**Current State**: Build number is back at `"22"`

---

### 2. lib/services/blips.ts
**File**: `/Users/kidheat/blipss/blipss/lib/services/blips.ts`

**Changes Made** (lines 110-161):

#### Added 10-second timeout to getNearbyBlips RPC call:
```typescript
// Add 10 second timeout to RPC call
const timeoutPromise = new Promise((_, reject) =>
  setTimeout(() => reject(new Error('RPC call timed out after 10 seconds')), 10000)
);
```

#### Added Promise.race with fallback query:
```typescript
const { data, error } = await Promise.race([
  retryWithBackoff(async () => {
    console.log('🔍 [getNearbyBlips] Calling RPC get_nearby_blips...');
    const result = await supabase.rpc('get_nearby_blips', {
      user_lat: latitude,
      user_lng: longitude,
      radius_meters: effectiveRadius,
    });

    console.log('🔍 [getNearbyBlips] RPC result:', {
      hasData: !!result.data,
      dataLength: result.data?.length,
      hasError: !!result.error,
      errorCode: result.error?.code,
      errorMessage: result.error?.message
    });

    if (result.error) {
      throw result.error;
    }

    return result;
  }),
  timeoutPromise
]).catch(async (err) => {
  console.log('⚠️ [getNearbyBlips] RPC failed, falling back to direct query:', err.message);

  // Fallback: direct query for all public blips
  const { data: fallbackData, error: fallbackError } = await supabase
    .from('blips')
    .select('*')
    .eq('is_public', true)
    .limit(100);

  if (fallbackError) {
    return { data: null, error: fallbackError };
  }

  // Add distance calculation
  const blipsWithDistance = (fallbackData || []).map((blip: any) => ({
    ...blip,
    distance_meters: 0 // We'll set this to 0 for now since we can't calculate it without the RPC
  }));

  console.log('✅ Fallback query returned:', blipsWithDistance.length, 'blips');
  return { data: blipsWithDistance, error: null };
});
```

**Original Code** (before changes):
```typescript
const { data, error } = await retryWithBackoff(async () => {
  const result = await supabase.rpc('get_nearby_blips', {
    user_lat: latitude,
    user_lng: longitude,
    radius_meters: effectiveRadius,
  });

  if (result.error) {
    throw result.error;
  }

  return result;
});
```

**To Revert**: Remove timeout and fallback, restore simple retryWithBackoff call

---

## Database Migrations Created

### 1. fix_privacy_columns.sql
**File**: `/Users/kidheat/blipss/blipss/supabase/migrations/fix_privacy_columns.sql`

**Status**: ✅ RAN SUCCESSFULLY

**Changes**:
- Fixed all `scheduled_for` → `scheduled_at` references
- Added `friends_only` column if not exists
- Updated `get_nearby_blips` RPC function

**Key SQL**:
```sql
ALTER TABLE blips
ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS friends_only BOOLEAN DEFAULT false;

CREATE OR REPLACE FUNCTION get_nearby_blips(...)
-- Uses scheduled_at instead of scheduled_for
```

---

### 2. fix_rpc_with_security_invoker.sql
**File**: `/Users/kidheat/blipss/blipss/supabase/migrations/fix_rpc_with_security_invoker.sql`

**Status**: ✅ RAN SUCCESSFULLY

**Changes**:
- Changed to `SECURITY DEFINER`
- Added `SET search_path = public`
- Added explicit `GRANT EXECUTE` permissions
- Added `LIMIT 1000` to query

**Key SQL**:
```sql
CREATE OR REPLACE FUNCTION get_nearby_blips(...)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
-- Function body with explicit privacy logic
-- Added LIMIT 1000
$$;

GRANT EXECUTE ON FUNCTION get_nearby_blips(...) TO authenticated;
GRANT EXECUTE ON FUNCTION get_nearby_blips(...) TO anon;
```

---

### 3. fix_get_nearby_blips_security_invoker.sql
**File**: `/Users/kidheat/blipss/blipss/supabase/migrations/fix_get_nearby_blips_security_invoker.sql`

**Status**: ✅ RAN SUCCESSFULLY (most recent)

**Changes**:
- Changed to `SECURITY INVOKER` (uses caller's permissions)
- Removed privacy logic from function (relies on RLS policies)
- Simplified query

**Key SQL**:
```sql
CREATE OR REPLACE FUNCTION get_nearby_blips(...)
LANGUAGE plpgsql
SECURITY INVOKER  -- Use caller's permissions instead of function owner's
AS $$
BEGIN
  RETURN QUERY
  SELECT ... FROM blips b
  WHERE (b.scheduled_at IS NULL OR b.scheduled_at <= NOW())
  -- No privacy logic - RLS policies handle it
  ORDER BY distance_meters
  LIMIT 1000;
END;
$$;
```

---

### 4. fix_rls_policies.sql
**File**: `/Users/kidheat/blipss/blipss/supabase/migrations/fix_rls_policies.sql`

**Status**: ❌ CREATED BUT NOT RUN

**Changes**:
- Drops all existing RLS policies
- Creates simplified "allow all SELECT" policy
- Keeps restrictive INSERT/UPDATE/DELETE policies

**Key SQL**:
```sql
DROP POLICY IF EXISTS "Users can view public blips" ON blips;
DROP POLICY IF EXISTS "Users can view their own blips" ON blips;
-- ... more drops

CREATE POLICY "Allow all SELECT" ON blips FOR SELECT USING (true);
CREATE POLICY "Allow own INSERT" ON blips FOR INSERT WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Allow own UPDATE" ON blips FOR UPDATE USING (auth.uid() = user_id);
CREATE POLICY "Allow own DELETE" ON blips FOR DELETE USING (auth.uid() = user_id);
```

---

## Test Files Created

### test-rpc-quick.js
**File**: `/Users/kidheat/blipss/blipss/test-rpc-quick.js`

**Purpose**: Standalone test to verify RPC function works
**Result**: ✅ SUCCESS - RPC completed in 234ms, returned 7 blips

```javascript
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testRPC() {
  console.log('🧪 Testing get_nearby_blips RPC...');
  const startTime = Date.now();

  try {
    const { data, error } = await Promise.race([
      supabase.rpc('get_nearby_blips', {
        user_lat: 34.1724,
        user_lng: -118.9825,
        radius_meters: 10000
      }),
      new Promise((_, reject) =>
        setTimeout(() => reject(new Error('TIMEOUT after 5 seconds')), 5000)
      )
    ]);

    const elapsed = Date.now() - startTime;

    if (error) {
      console.error('❌ RPC error:', error);
    } else {
      console.log(`✅ RPC completed in ${elapsed}ms`);
      console.log(`📊 Found ${data?.length || 0} blips`);
    }
  } catch (err) {
    console.error('❌ Test failed:', err.message);
  }
}

testRPC();
```

---

### check-rls-policies.sql
**File**: `/Users/kidheat/blipss/blipss/check-rls-policies.sql`

**Purpose**: Query to inspect current RLS configuration

```sql
-- Check RLS policies
SELECT
  schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE tablename = 'blips';

-- Check if RLS is enabled
SELECT tablename, rowsecurity
FROM pg_tables
WHERE schemaname = 'public' AND tablename = 'blips';
```

---

### check-current-policies.sql
**File**: `/Users/kidheat/blipss/blipss/check-current-policies.sql`

**Purpose**: Simpler version to check current policies

```sql
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual
FROM pg_policies
WHERE tablename = 'blips'
ORDER BY policyname;
```

---

## Dependencies Added

### @react-native-picker/picker
**Command**: `npx expo install @react-native-picker/picker`
**Reason**: Missing dependency causing import error
**Status**: ✅ Installed successfully

### react-native-compressor
**Command**: `cd ios && pod install && cd ..`
**Reason**: Native module not linked
**Status**: ✅ 109 pods installed successfully

---

## Build Commands Run

1. `npx expo install @react-native-picker/picker`
2. `cd ios && pod install && cd ..` (109 pods installed)
3. `npx expo start --clear` (multiple times)
4. `npx expo run:ios` (multiple times)
5. `rm -rf node_modules && npm install` (clean reinstall)
6. `pkill -f "expo start"` (kill Metro processes)

---

## What We Discovered

### ✅ Verified Working:
- Database queries return correct data when called directly (7 blips in 234ms)
- Avatar URLs exist and load successfully
- RPC function SQL is correct and executes quickly
- Version 22 works perfectly on user's actual iPhone
- iOS build completes successfully with 0 errors
- Authentication works (user can sign in, avatar loads)
- Cluster redesign was implemented and working in simulator before admin changes

### ❌ Broken in Simulator:
- `getNearbyBlips` RPC call times out indefinitely
- Direct table queries also hang (not RPC-specific)
- Any authenticated SELECT query to `blips` table hangs

### 🔍 Root Cause Hypothesis:
- **Not an RPC issue** - Direct queries also fail
- **Not a database issue** - RPC test works standalone
- **Not an auth issue** - Avatar loading works
- **Simulator-specific** - Works on real device
- **Likely culprit**: Admin dashboard changes introduced RLS policy or permission issue that only manifests in simulator environment

---

## Files Modified Summary

| File | Status | Changes |
|------|--------|---------|
| `app.config.js` | MODIFIED | Build number toggled 22→23→22 |
| `lib/services/blips.ts` | MODIFIED | Added timeout + fallback to getNearbyBlips |
| `supabase/migrations/fix_privacy_columns.sql` | CREATED | Fixed scheduled_for→scheduled_at |
| `supabase/migrations/fix_rpc_with_security_invoker.sql` | CREATED | SECURITY DEFINER version |
| `supabase/migrations/fix_get_nearby_blips_security_invoker.sql` | CREATED | SECURITY INVOKER version |
| `supabase/migrations/fix_rls_policies.sql` | CREATED | Simplified RLS policies (NOT RUN) |
| `test-rpc-quick.js` | CREATED | Standalone RPC test |
| `check-rls-policies.sql` | CREATED | Inspect RLS config |
| `check-current-policies.sql` | CREATED | Check policies |

---

## To Revert to Working State

### 1. Code Files to Revert:

**lib/services/blips.ts** - lines 110-161
Remove timeout and fallback logic, restore simple RPC call:
```typescript
const { data, error } = await retryWithBackoff(async () => {
  const result = await supabase.rpc('get_nearby_blips', {
    user_lat: latitude,
    user_lng: longitude,
    radius_meters: effectiveRadius,
  });

  if (result.error) {
    throw result.error;
  }

  return result;
});
```

### 2. Database Migrations to Consider:

The `scheduled_for` → `scheduled_at` fix should STAY (it was a real bug).

The RLS/RPC function changes may need to be reverted to pre-admin-dashboard state.

**Next step**: Identify what RPC function and RLS policies looked like BEFORE admin dashboard changes.

### 3. Files to Delete:

These were created during troubleshooting and can be removed:
- `test-rpc-quick.js`
- `check-rls-policies.sql`
- `check-current-policies.sql`
- `supabase/migrations/fix_rls_policies.sql` (never ran)

---

## User Requested Next Steps

1. ✅ Create this changelog (DONE)
2. ⏳ Revert all files to state before admin dashboard changes
3. ⏳ Document Supabase migrations needed
4. ⏳ Rebuild functionality one-by-one to identify breaking change

---

## Admin Dashboard Functionality Added (After Cluster Redesign)

According to conversation history, these features were added AFTER the cluster redesign:

1. **Admin role detection** - User can be marked as admin
2. **Admin sees all blips globally** - Changed radius from 10km to 1000km for admins
3. **Admin dashboard modifications** - Specific UI/UX changes for admin users

**These changes likely introduced the RLS/permission issue that broke the simulator.**

---

## Important Notes

- **Version 22 works perfectly on actual iPhone**
- **Cluster redesign worked in simulator**
- **Problems started after admin dashboard changes**
- **Simulator-specific issue** (network timeout with authenticated queries)
- **RPC function itself works correctly** (tested standalone)

---

## Questions to Answer Before Rebuilding

1. What did the `get_nearby_blips` RPC function look like before admin changes?
2. What RLS policies existed before admin changes?
3. Did admin changes add new database permissions or roles?
4. Are there permission dialog issues in simulator initialization?

---

**End of Changelog**
