-- Add scheduled_for column to blips table
ALTER TABLE blips
ADD COLUMN IF NOT EXISTS scheduled_for TIMESTAMP WITH TIME ZONE;

-- Add friends_only column to blips table
ALTER TABLE blips
ADD COLUMN IF NOT EXISTS friends_only BOOLEAN DEFAULT false;

-- Add index for faster queries on scheduled blips
CREATE INDEX IF NOT EXISTS idx_blips_scheduled_for
ON blips(user_id, scheduled_for)
WHERE scheduled_for IS NOT NULL;

-- Add index for friends_only queries
CREATE INDEX IF NOT EXISTS idx_blips_friends_only
ON blips(friends_only)
WHERE friends_only = true;
