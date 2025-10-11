-- Add is_banned column to users table for admin ban functionality
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_banned BOOLEAN DEFAULT false;

-- Add index for better query performance
CREATE INDEX IF NOT EXISTS idx_users_is_banned ON users(is_banned);
