-- Allow anonymous users to read from users table for login username lookup
-- This is required for the login flow to work when users login with username instead of email

CREATE POLICY IF NOT EXISTS users_select_anon_for_login ON users
  FOR SELECT
  TO anon
  USING (true);

-- This policy allows unauthenticated users to query the users table
-- to look up email addresses by username during login.
-- The authenticated users_select policy still applies for logged-in users.
