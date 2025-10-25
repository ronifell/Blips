-- Create video_replies table
CREATE TABLE IF NOT EXISTS video_replies (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  blip_id UUID NOT NULL REFERENCES blips(id) ON DELETE CASCADE,
  replied_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  location_lat DOUBLE PRECISION NOT NULL,
  location_lon DOUBLE PRECISION NOT NULL,
  is_read BOOLEAN DEFAULT FALSE,
  likes_count INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS video_replies_blip_id_idx ON video_replies(blip_id);
CREATE INDEX IF NOT EXISTS video_replies_replied_by_idx ON video_replies(replied_by);
CREATE INDEX IF NOT EXISTS video_replies_created_at_idx ON video_replies(created_at DESC);
CREATE INDEX IF NOT EXISTS video_replies_is_read_idx ON video_replies(is_read) WHERE is_read = FALSE;

-- Add compound index for checking user reply limits (2 per 24 hours)
CREATE INDEX IF NOT EXISTS video_replies_user_time_idx ON video_replies(replied_by, blip_id, created_at DESC);

-- Enable Row Level Security
ALTER TABLE video_replies ENABLE ROW LEVEL SECURITY;

-- Policy: Users can view all video replies for blips they own
CREATE POLICY "Users can view replies to their own blips"
  ON video_replies
  FOR SELECT
  USING (
    blip_id IN (
      SELECT id FROM blips WHERE user_id = auth.uid()
    )
  );

-- Policy: Users can create video replies (rate limiting enforced in app logic)
CREATE POLICY "Authenticated users can create video replies"
  ON video_replies
  FOR INSERT
  WITH CHECK (
    auth.role() = 'authenticated'
    AND replied_by = auth.uid()
  );

-- Policy: Users can update their own video replies (for like counts)
CREATE POLICY "Users can update their own video replies"
  ON video_replies
  FOR UPDATE
  USING (replied_by = auth.uid());

-- Policy: Blip owners can delete video replies on their blips
CREATE POLICY "Blip owners can delete video replies"
  ON video_replies
  FOR DELETE
  USING (
    blip_id IN (
      SELECT id FROM blips WHERE user_id = auth.uid()
    )
  );

-- Policy: Reply creators can delete their own replies
CREATE POLICY "Reply creators can delete their own replies"
  ON video_replies
  FOR DELETE
  USING (replied_by = auth.uid());

-- Add allow_video_replies column to blips table
ALTER TABLE blips ADD COLUMN IF NOT EXISTS allow_video_replies BOOLEAN DEFAULT TRUE;

-- Create video_reply_likes table for tracking who liked each reply
CREATE TABLE IF NOT EXISTS video_reply_likes (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  reply_id UUID NOT NULL REFERENCES video_replies(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(reply_id, user_id)
);

-- Add indexes
CREATE INDEX IF NOT EXISTS video_reply_likes_reply_id_idx ON video_reply_likes(reply_id);
CREATE INDEX IF NOT EXISTS video_reply_likes_user_id_idx ON video_reply_likes(user_id);

-- Enable RLS
ALTER TABLE video_reply_likes ENABLE ROW LEVEL SECURITY;

-- Policies for video_reply_likes
CREATE POLICY "Users can view likes on replies to their blips"
  ON video_reply_likes
  FOR SELECT
  USING (
    reply_id IN (
      SELECT vr.id FROM video_replies vr
      JOIN blips b ON vr.blip_id = b.id
      WHERE b.user_id = auth.uid()
    )
  );

CREATE POLICY "Authenticated users can like replies"
  ON video_reply_likes
  FOR INSERT
  WITH CHECK (
    auth.role() = 'authenticated'
    AND user_id = auth.uid()
  );

CREATE POLICY "Users can unlike replies"
  ON video_reply_likes
  FOR DELETE
  USING (user_id = auth.uid());

-- Function to increment reply like count
CREATE OR REPLACE FUNCTION increment_video_reply_like_count(reply_id_param UUID)
RETURNS INTEGER AS $$
DECLARE
  new_count INTEGER;
BEGIN
  UPDATE video_replies
  SET likes_count = likes_count + 1
  WHERE id = reply_id_param
  RETURNING likes_count INTO new_count;

  RETURN new_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to decrement reply like count
CREATE OR REPLACE FUNCTION decrement_video_reply_like_count(reply_id_param UUID)
RETURNS INTEGER AS $$
DECLARE
  new_count INTEGER;
BEGIN
  UPDATE video_replies
  SET likes_count = GREATEST(0, likes_count - 1)
  WHERE id = reply_id_param
  RETURNING likes_count INTO new_count;

  RETURN new_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get reply count for a blip
CREATE OR REPLACE FUNCTION get_video_reply_count(blip_id_param UUID)
RETURNS INTEGER AS $$
DECLARE
  reply_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO reply_count
  FROM video_replies
  WHERE blip_id = blip_id_param;

  RETURN reply_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get unread reply count for a blip
CREATE OR REPLACE FUNCTION get_unread_reply_count(blip_id_param UUID)
RETURNS INTEGER AS $$
DECLARE
  unread_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO unread_count
  FROM video_replies
  WHERE blip_id = blip_id_param AND is_read = FALSE;

  RETURN unread_count;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to check if user can reply (2 replies per 24 hours limit)
CREATE OR REPLACE FUNCTION can_user_reply_to_blip(blip_id_param UUID, user_id_param UUID)
RETURNS BOOLEAN AS $$
DECLARE
  reply_count INTEGER;
BEGIN
  SELECT COUNT(*)
  INTO reply_count
  FROM video_replies
  WHERE blip_id = blip_id_param
    AND replied_by = user_id_param
    AND created_at > NOW() - INTERVAL '24 hours';

  RETURN reply_count < 2;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
