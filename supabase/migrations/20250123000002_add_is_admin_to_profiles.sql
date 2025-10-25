-- Add is_admin column to users table if it doesn't exist
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_name = 'users'
        AND column_name = 'is_admin'
    ) THEN
        ALTER TABLE users ADD COLUMN is_admin BOOLEAN DEFAULT false;
    END IF;
END $$;

-- Update RLS policy to allow users to read their own profile
DROP POLICY IF EXISTS "Users can read own profile" ON users;
CREATE POLICY "Users can read own profile"
    ON users
    FOR SELECT
    USING (auth.uid() = id);

-- Allow authenticated users to read users (needed for admin check)
DROP POLICY IF EXISTS "Authenticated users can read users" ON users;
CREATE POLICY "Authenticated users can read users"
    ON users
    FOR SELECT
    TO authenticated
    USING (true);

-- Comment showing how to make a user an admin
-- Run this command manually in SQL Editor, replacing 'your-email@example.com' with your actual email:
-- UPDATE users SET is_admin = true WHERE email = 'your-email@example.com';
