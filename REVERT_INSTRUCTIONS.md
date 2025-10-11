# REVERT INSTRUCTIONS - Fix Simulator Timeout Issue

## Problem Summary

The iOS simulator was experiencing timeout errors when loading blips. Root cause identified:

**Admin RLS policies added to the `blips` table perform EXISTS subqueries on the `users` table for EVERY blips query, causing timeouts in the simulator environment.**

Specifically, this policy:
```sql
CREATE POLICY "Allow admins to view all blips"
  ON blips FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid() AND users.is_admin = true
    )
  );
```

This subquery runs on every `getNearbyBlips()` call, which happens immediately on map load. In the simulator, this causes indefinite hangs.

---

## What Broke the Simulator

These migrations were added for admin dashboard functionality:

1. `add_admin_permissions.sql` - Added 3 admin RLS policies to blips table
2. `add_admin_followers_access.sql` - Added 1 admin RLS policy to followers table
3. `create_profile_reports.sql` - Added profile reporting (safe)
4. `create_blip_reports_table.sql` - Added blip reporting (safe)

**The RLS policies on the blips table are the culprit.**

---

## How to Revert

### Step 1: Run the Revert Migration in Supabase

Copy and run this SQL in your Supabase SQL Editor:

```sql
-- File: supabase/migrations/revert_admin_rls_policies.sql

-- Drop admin policies that were added
DROP POLICY IF EXISTS "Allow admins to view all blips" ON blips;
DROP POLICY IF EXISTS "Allow admins to delete any blip" ON blips;
DROP POLICY IF EXISTS "Allow admins to update any blip" ON blips;
DROP POLICY IF EXISTS "Allow admins to view all followers" ON followers;
```

**Verification:**
After running, check that no admin policies exist on blips:
```sql
SELECT policyname, cmd FROM pg_policies WHERE tablename = 'blips' ORDER BY policyname;
```

You should NOT see any policies with "admin" in the name.

---

### Step 2: Revert Code Changes in lib/services/blips.ts

**File**: `/Users/kidheat/blipss/blipss/lib/services/blips.ts`

**Find this code** (lines 110-161):
```typescript
// Add 10 second timeout to RPC call
const timeoutPromise = new Promise((_, reject) =>
  setTimeout(() => reject(new Error('RPC call timed out after 10 seconds')), 10000)
);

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
    distance_meters: 0
  }));

  console.log('✅ Fallback query returned:', blipsWithDistance.length, 'blips');
  return { data: blipsWithDistance, error: null };
});
```

**Replace with this simpler version**:
```typescript
const { data, error } = await retryWithBackoff(async () => {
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
});
```

**What's changing**: Removing the timeout and fallback logic that was added as a workaround. Once the RLS policies are removed, these won't be needed.

---

### Step 3: Clean Build

After making the code changes:

```bash
# Kill all Expo processes
pkill -f "expo start"

# Clean Metro bundler cache
npx expo start --clear
```

Then rebuild in simulator:
```bash
npx expo run:ios
```

---

## What Admin Functionality Still Works

After this revert, the admin functionality that DOES still work:

1. ✅ **Admin radius expansion** - Admins get 1000km radius instead of 10km (application-level logic in `getNearbyBlips()`)
2. ✅ **Admin role detection** - `AuthContext` still loads `is_admin` from users table
3. ✅ **Profile reporting** - profile_reports table and its admin policies (not queried on map load)
4. ✅ **Blip reporting** - blip_reports table and its admin policies (not queried on map load)

### What Gets Removed

❌ **Database-level admin access enforcement** - The RLS policies that allowed admins to bypass privacy restrictions at the database level

This is actually fine because:
- The admin radius change gives admins access to more blips anyway
- The RPC function already handles privacy logic
- Admin features can be added back later using SECURITY DEFINER functions instead of RLS policies

---

## Alternative Admin Implementation (Future)

If you want to restore admin privileges without RLS policies, use a SECURITY DEFINER function:

```sql
CREATE OR REPLACE FUNCTION admin_get_all_blips()
RETURNS TABLE (...)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  is_user_admin boolean;
BEGIN
  -- Check if user is admin ONCE at function start
  SELECT is_admin INTO is_user_admin
  FROM users
  WHERE id = auth.uid();

  -- Return appropriate data based on admin status
  IF is_user_admin THEN
    RETURN QUERY SELECT * FROM blips;
  ELSE
    RETURN QUERY SELECT * FROM blips WHERE is_public = true;
  END IF;
END;
$$;
```

This avoids the RLS subquery problem because:
1. Admin check happens ONCE per function call, not per row
2. Function runs with elevated permissions (SECURITY DEFINER)
3. No RLS policies are involved

---

## Files to Clean Up (Optional)

These test files were created during troubleshooting and can be deleted:

- `test-rpc-quick.js`
- `check-rls-policies.sql`
- `check-current-policies.sql`
- `supabase/migrations/fix_rls_policies.sql` (never ran)

---

## Verification Checklist

After revert, verify:

- [ ] Run `revert_admin_rls_policies.sql` in Supabase
- [ ] Verify no admin policies on blips: `SELECT policyname FROM pg_policies WHERE tablename = 'blips'`
- [ ] Revert timeout code in `lib/services/blips.ts`
- [ ] Clean Metro cache: `npx expo start --clear`
- [ ] Rebuild iOS: `npx expo run:ios`
- [ ] Test simulator loads blips successfully
- [ ] Test admin user still gets extended radius
- [ ] No timeout errors in console

---

## What We Learned

**RLS policies with EXISTS subqueries on every row are dangerous for performance.**

Instead of:
```sql
CREATE POLICY "admin_access" ON blips FOR SELECT
USING (EXISTS (SELECT 1 FROM users WHERE users.id = auth.uid() AND users.is_admin = true));
```

Use:
- SECURITY DEFINER functions that check admin status once
- Application-level access control
- Cached admin status checks

---

**End of Revert Instructions**
