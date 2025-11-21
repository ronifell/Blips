-- Fix RLS policies for blips table
-- Run this in Supabase Dashboard -> SQL Editor

-- Drop all existing policies on blips
DROP POLICY IF EXISTS "Users can view public blips" ON blips;
DROP POLICY IF EXISTS "Users can view their own blips" ON blips;
DROP POLICY IF EXISTS "Users can view friends only blips from friends" ON blips;
DROP POLICY IF EXISTS "Users can insert their own blips" ON blips;
DROP POLICY IF EXISTS "Users can update their own blips" ON blips;
DROP POLICY IF EXISTS "Users can delete their own blips" ON blips;
DROP POLICY IF EXISTS "Allow all SELECT" ON blips;
DROP POLICY IF EXISTS "Allow own INSERT" ON blips;
DROP POLICY IF EXISTS "Allow own UPDATE" ON blips;
DROP POLICY IF EXISTS "Allow own DELETE" ON blips;

-- Create simple policies that allow authenticated users to read everything
CREATE POLICY "Allow authenticated SELECT" ON blips
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow own INSERT" ON blips
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Allow own UPDATE" ON blips
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "Allow own DELETE" ON blips
  FOR DELETE
  TO authenticated
  USING (auth.uid() = user_id);

-- Fix RLS policies for users table
DROP POLICY IF EXISTS "Users can view all profiles" ON users;
DROP POLICY IF EXISTS "Users can update own profile" ON users;
DROP POLICY IF EXISTS "Allow authenticated SELECT users" ON users;
DROP POLICY IF EXISTS "Allow own UPDATE users" ON users;

CREATE POLICY "Allow authenticated SELECT users" ON users
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Allow own UPDATE users" ON users
  FOR UPDATE
  TO authenticated
  USING (auth.uid() = id);

-- Make sure RLS is enabled
ALTER TABLE blips ENABLE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;

-- Check policies (for verification)
SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
FROM pg_policies
WHERE tablename IN ('blips', 'users')
ORDER BY tablename, policyname;
