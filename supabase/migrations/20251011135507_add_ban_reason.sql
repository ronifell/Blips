-- Add ban_reason column to users table
-- This will store the reason why a user was banned, shown to the user

ALTER TABLE users ADD COLUMN IF NOT EXISTS ban_reason TEXT;

-- Add index for potential queries
CREATE INDEX IF NOT EXISTS idx_users_ban_reason ON users(ban_reason) WHERE ban_reason IS NOT NULL;

-- Add comment for documentation
COMMENT ON COLUMN users.ban_reason IS 'The reason why the user was banned, displayed to the user';
