-- Create table for personalized blip notifications
CREATE TABLE IF NOT EXISTS personalized_blip_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- The recipient who receives the notification
  blip_id UUID NOT NULL REFERENCES blips(id) ON DELETE CASCADE,
  creator_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE, -- The user who created the blip
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, blip_id) -- Prevent duplicate notifications for the same blip
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_personalized_blip_notifs_user_id ON personalized_blip_notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_personalized_blip_notifs_created_at ON personalized_blip_notifications(created_at);

-- Enable RLS
ALTER TABLE personalized_blip_notifications ENABLE ROW LEVEL SECURITY;

-- RLS Policy: Users can read their own notifications
CREATE POLICY "Users can read own personalized blip notifications"
  ON personalized_blip_notifications FOR SELECT
  USING (auth.uid() = user_id);
