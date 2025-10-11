-- REVERT ADMIN RLS POLICIES THAT CAUSED SIMULATOR TIMEOUT
--
-- The admin RLS policies added EXISTS subqueries that check the users table
-- on EVERY blips query, causing timeouts in the simulator environment.
--
-- This migration removes those problematic policies while keeping the
-- admin role functionality in the users table for future use.

-- ============================================================================
-- REMOVE ADMIN POLICIES FROM BLIPS TABLE
-- ============================================================================

-- Drop admin policies that were added in add_admin_permissions.sql
DROP POLICY IF EXISTS "Allow admins to view all blips" ON blips;
DROP POLICY IF EXISTS "Allow admins to delete any blip" ON blips;
DROP POLICY IF EXISTS "Allow admins to update any blip" ON blips;

-- ============================================================================
-- REMOVE ADMIN POLICIES FROM FOLLOWERS TABLE
-- ============================================================================

-- Drop admin policy from followers table
DROP POLICY IF EXISTS "Allow admins to view all followers" ON followers;

-- ============================================================================
-- NOTES
-- ============================================================================

-- The profile_reports and blip_reports tables still have admin policies,
-- but those are fine because they're not queried frequently and don't
-- affect the main map loading performance.

-- The users.is_admin column remains in place for future use, but we'll
-- handle admin access differently (e.g., through application logic or
-- a SECURITY DEFINER function that doesn't use RLS).

-- ============================================================================
-- VERIFICATION QUERY
-- ============================================================================

-- After running this migration, verify policies with:
-- SELECT policyname, cmd FROM pg_policies WHERE tablename = 'blips' ORDER BY policyname;

-- You should NOT see any policies with "admin" in the name for the blips table.
