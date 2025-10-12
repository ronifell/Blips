-- Set admin status for a user
-- IMPORTANT: Replace 'your-email@example.com' with your actual admin email address

-- Method 1: Set admin by email (recommended)
-- UPDATE users SET is_admin = true WHERE email = 'your-email@example.com';

-- Method 2: Set admin by username (if you know the username)
-- UPDATE users SET is_admin = true WHERE username = 'your-username';

-- Method 3: Set the first user as admin (if this is a fresh installation)
-- UPDATE users SET is_admin = true WHERE created_at = (SELECT MIN(created_at) FROM users);

-- Uncomment ONE of the methods above and replace the placeholder values with your actual data
-- Then run: supabase db push

-- Example:
-- UPDATE users SET is_admin = true WHERE email = 'admin@blipss.com';

-- To verify the admin was set correctly, run:
-- SELECT id, username, email, is_admin FROM users WHERE is_admin = true;
