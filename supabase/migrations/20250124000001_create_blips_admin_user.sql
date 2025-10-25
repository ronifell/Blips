-- Create the Blips admin user profile
-- This user will be used for posting admin drops

-- First, you'll need to create an auth user in Supabase Auth manually with email 'blips@blipsdigital.com'
-- Then update the ID in the INSERT statement below

-- Insert the Blips user profile
-- IMPORTANT: Replace 'YOUR-AUTH-USER-ID' with the actual auth.users ID after creating the auth user
INSERT INTO users (id, username, is_verified, is_admin, created_at, updated_at)
VALUES (
  'YOUR-AUTH-USER-ID', -- Replace this with the actual UUID from auth.users
  'Blips',
  true, -- Verified account
  true, -- Admin privileges
  NOW(),
  NOW()
)
ON CONFLICT (id) DO UPDATE
SET
  username = 'Blips',
  is_verified = true,
  is_admin = true;

-- Instructions:
-- 1. Go to Supabase Dashboard > Authentication > Users
-- 2. Click "Add User"
-- 3. Create user with email: blips@blipsdigital.com
-- 4. Copy the user's UUID
-- 5. Replace 'YOUR-AUTH-USER-ID' above with that UUID
-- 6. Run this SQL in the SQL Editor
