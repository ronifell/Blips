-- Create table for owner-engaged notifications
CREATE TABLE IF NOT EXISTS owner_engaged_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- The comment author who receives the notification
  blip_id UUID NOT NULL REFERENCES blips(id) ON DELETE CASCADE,
  comment_id UUID NOT NULL REFERENCES blip_comments(id) ON DELETE CASCADE, -- Top-level comment that became owner-engaged
  owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- The blip owner who engaged
  action_type TEXT NOT NULL CHECK (action_type IN ('liked', 'replied', 'liked_and_replied')),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, comment_id) -- Prevent duplicate notifications for the same comment
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_owner_engaged_notifs_user_id ON owner_engaged_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_owner_engaged_notifs_created_at ON owner_engaged_notifications(created_at);

-- Enable RLS
ALTER TABLE owner_engaged_notifications ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can read their own notifications
CREATE POLICY "Users can read own owner-engaged notifications"
  ON owner_engaged_notifications FOR SELECT
  USING (auth.uid() = user_id);
