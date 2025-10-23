-- Final fix for RLS infinite recursion in users table and storage policies
--
-- Problem: The "users_select_excluding_blocks" policy was using auth.uid(),
-- which caused infinite recursion when storage policies checked authentication
--
-- Root Cause: auth.uid() internally queries the users table, so when storage
-- policies try to authenticate, they trigger users table RLS policies that
-- call auth.uid(), which queries users table again -> infinite loop
--
-- Solution: Use auth.jwt() ->> 'sub' instead of auth.uid() in all policies
-- to read user ID directly from JWT token without querying the database

-- ============================================================================
-- DROP ALL EXISTING POLICIES ON USERS TABLE
-- ============================================================================

DROP POLICY IF EXISTS "users_select_excluding_blocks" ON users;
DROP POLICY IF EXISTS "users_select_policy" ON users;
DROP POLICY IF EXISTS "users_insert" ON users;
DROP POLICY IF EXISTS "users_insert_policy" ON users;
DROP POLICY IF EXISTS "users_update" ON users;
DROP POLICY IF EXISTS "users_update_policy" ON users;
DROP POLICY IF EXISTS "Admins can delete any user" ON users;
DROP POLICY IF EXISTS "Admins can update any user" ON users;
DROP POLICY IF EXISTS "Users can view all profiles" ON users;
DROP POLICY IF EXISTS "Users can update own profile" ON users;
DROP POLICY IF EXISTS "Users can update their own profile" ON users;
DROP POLICY IF EXISTS "Users can insert own profile" ON users;
DROP POLICY IF EXISTS "users_select_anon_for_login" ON users;

-- ============================================================================
-- CREATE CLEAN, NON-RECURSIVE POLICIES FOR USERS TABLE
-- ============================================================================

-- Allow public SELECT (needed for viewing profiles and login flows)
CREATE POLICY "allow_public_select_users"
  ON users
  FOR SELECT
  USING (true);

-- Allow authenticated users to update their own record only
CREATE POLICY "allow_authenticated_update_own_user"
  ON users
  FOR UPDATE
  TO authenticated
  USING ((auth.jwt() ->> 'sub') = id::text);

-- Allow authenticated users to insert their own record during signup
CREATE POLICY "allow_authenticated_insert_own_user"
  ON users
  FOR INSERT
  TO authenticated
  WITH CHECK ((auth.jwt() ->> 'sub') = id::text);

-- ============================================================================
-- CLEAN UP STORAGE.OBJECTS POLICIES (if any still use auth.uid())
-- ============================================================================

-- Drop old storage policies that might use auth.uid()
DROP POLICY IF EXISTS "Users can delete own videos" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own videos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload videos" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can view blip videos" ON storage.objects;

-- Ensure storage policies use auth.jwt() ->> 'sub' instead of auth.uid()
DROP POLICY IF EXISTS "Users can upload their own files" ON storage.objects;
DROP POLICY IF EXISTS "Users can update their own files" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete their own files" ON storage.objects;
DROP POLICY IF EXISTS "Public read access" ON storage.objects;

-- Create storage policies using auth.jwt() to avoid recursion
CREATE POLICY "Users can upload their own files"
  ON storage.objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'blip-videos'
    AND (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
  );

CREATE POLICY "Users can update their own files"
  ON storage.objects
  FOR UPDATE
  TO authenticated
  USING (
    bucket_id = 'blip-videos'
    AND (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
  );

CREATE POLICY "Users can delete their own files"
  ON storage.objects
  FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'blip-videos'
    AND (storage.foldername(name))[1] = (auth.jwt() ->> 'sub')
  );

CREATE POLICY "Public read access"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'blip-videos');

-- ============================================================================
-- VERIFICATION
-- ============================================================================

-- Verify users table policies
-- Expected: 3 policies, none using auth.uid()
-- SELECT policyname, cmd, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'users'
-- ORDER BY cmd, policyname;

-- Verify storage.objects policies
-- Expected: 4 policies, all using auth.jwt() ->> 'sub'
-- SELECT policyname, cmd, qual, with_check
-- FROM pg_policies
-- WHERE schemaname = 'storage' AND tablename = 'objects'
-- ORDER BY cmd, policyname;

-- ============================================================================
-- NOTES
-- ============================================================================

-- Key Insight: auth.uid() causes recursion because it queries the auth.users
-- view, which has security definer functions that check the public.users table.
-- When storage policies try to authenticate, they trigger this chain:
--
-- 1. Storage policy checks: (storage.foldername(name))[1] = auth.uid()::text
-- 2. auth.uid() queries auth.users view
-- 3. auth.users security definer function checks public.users table
-- 4. public.users RLS policy evaluates and calls auth.uid() again
-- 5. INFINITE RECURSION!
--
-- Solution: auth.jwt() ->> 'sub' reads directly from the JWT token in memory,
-- bypassing all database queries and RLS policies entirely.
