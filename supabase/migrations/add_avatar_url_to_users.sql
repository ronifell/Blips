-- Add avatar_url column to users table for profile pictures
-- The users table is created automatically by Supabase Auth
-- We just need to add the avatar_url column

ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;

-- Add index for better query performance
CREATE INDEX IF NOT EXISTS idx_users_avatar_url ON users(avatar_url) WHERE avatar_url IS NOT NULL;

-- Allow users to update their own avatar
-- First check if the policy already exists, if not create it
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename = 'users'
    AND policyname = 'Users can update their own profile'
  ) THEN
    CREATE POLICY "Users can update their own profile"
      ON users
      FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
  END IF;
END $$;

-- Allow users to select their own and other users' basic info
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
    AND tablename = 'users'
    AND policyname = 'Users can view all profiles'
  ) THEN
    CREATE POLICY "Users can view all profiles"
      ON users
      FOR SELECT
      TO authenticated
      USING (true);
  END IF;
END $$;
