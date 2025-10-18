-- Add is_private column to users table for private profile functionality
-- Private profiles: followers can see General category only, other categories are locked

ALTER TABLE users
ADD COLUMN IF NOT EXISTS is_private BOOLEAN DEFAULT FALSE;

-- Add index for efficient querying of private profiles
CREATE INDEX IF NOT EXISTS idx_users_is_private
ON users(is_private)
WHERE is_private = TRUE;

-- Comment for documentation
COMMENT ON COLUMN users.is_private IS 'When TRUE, user profile is private: followers can see General category only, other categories are locked. Non-followers see basic profile info only.';
