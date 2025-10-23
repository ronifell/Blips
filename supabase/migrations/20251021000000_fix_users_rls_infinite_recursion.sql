-- SUPERSEDED BY: 20251021115600_fix_rls_infinite_recursion_final.sql
--
-- This migration was incomplete and did not fully resolve the infinite recursion issue.
-- The problem was that it still used auth.uid() which causes recursion.
-- See 20251021115600_fix_rls_infinite_recursion_final.sql for the complete fix.
--
-- Fix infinite recursion in users table RLS policies (INCOMPLETE - DO NOT USE)
--
-- Problem: Multiple overlapping policies with inconsistent role targeting
-- were causing infinite recursion when updating user profiles
--
-- Solution: Drop all existing policies and create clean, properly scoped policies

-- ============================================================================
-- DROP ALL EXISTING POLICIES ON USERS TABLE
-- ============================================================================

-- Drop all possible policy names that might exist
DROP POLICY IF EXISTS "Users can view all profiles" ON users;
DROP POLICY IF EXISTS "Users can update own profile" ON users;
DROP POLICY IF EXISTS "Users can update their own profile" ON users;
DROP POLICY IF EXISTS "Users can insert own profile" ON users;
DROP POLICY IF EXISTS "users_select_anon_for_login" ON users;

-- ============================================================================
-- CREATE NEW, CLEAN POLICIES
-- ============================================================================

-- Allow everyone (including anon users) to view user profiles
-- This is needed for login flows and public profile viewing
CREATE POLICY "allow_public_select_users"
  ON users
  FOR SELECT
  TO public  -- Explicitly target all roles
  USING (true);

-- Allow authenticated users to update their own profile only
CREATE POLICY "allow_authenticated_update_own_user"
  ON users
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- Allow authenticated users to insert their own profile during signup
CREATE POLICY "allow_authenticated_insert_own_user"
  ON users
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

-- ============================================================================
-- NOTES
-- ============================================================================

-- These policies are designed to:
-- 1. Avoid any potential circular references or recursion
-- 2. Use explicit role targeting (public/authenticated) instead of mixed approaches
-- 3. Keep logic simple and non-overlapping
-- 4. Support both authenticated and anonymous access where needed

-- ============================================================================
-- VERIFICATION QUERY
-- ============================================================================

-- After running this migration, verify policies with:
-- SELECT schemaname, tablename, policyname, roles, cmd, qual, with_check
-- FROM pg_policies
-- WHERE tablename = 'users'
-- ORDER BY policyname;

-- Expected result: 3 policies
-- 1. allow_public_select_users (SELECT, public, true, -)
-- 2. allow_authenticated_update_own_user (UPDATE, authenticated, auth.uid() = id, -)
-- 3. allow_authenticated_insert_own_user (INSERT, authenticated, -, auth.uid() = id)
