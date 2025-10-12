-- Add is_verified column to users table for blue checkmark badges
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT FALSE;

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_users_is_verified ON users(is_verified) WHERE is_verified = true;

-- Add comment
COMMENT ON COLUMN users.is_verified IS 'Whether the user has a verified blue checkmark badge';
