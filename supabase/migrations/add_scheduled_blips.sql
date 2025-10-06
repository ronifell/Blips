-- Add scheduled blips and privacy features to blips table

-- Add new columns to blips table
ALTER TABLE blips
ADD COLUMN IF NOT EXISTS visibility text DEFAULT 'public' CHECK (visibility IN ('public', 'friends_only')),
ADD COLUMN IF NOT EXISTS scheduled_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS delete_at timestamp with time zone,
ADD COLUMN IF NOT EXISTS is_scheduled boolean DEFAULT false;

-- Create index for scheduled blips to improve query performance
CREATE INDEX IF NOT EXISTS idx_blips_scheduled_at ON blips(scheduled_at) WHERE scheduled_at IS NOT NULL;

-- Create index for delete_at to help with cleanup jobs
CREATE INDEX IF NOT EXISTS idx_blips_delete_at ON blips(delete_at) WHERE delete_at IS NOT NULL;

-- Create index for visibility filtering
CREATE INDEX IF NOT EXISTS idx_blips_visibility ON blips(visibility);

-- Update get_nearby_blips function to filter by scheduled_at and visibility
CREATE OR REPLACE FUNCTION get_nearby_blips(
  user_lat double precision,
  user_lng double precision,
  radius_meters double precision DEFAULT 10000
)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  video_url text,
  thumbnail_url text,
  latitude double precision,
  longitude double precision,
  title text,
  description text,
  duration integer,
  views_count integer,
  is_public boolean,
  visibility text,
  scheduled_at timestamp with time zone,
  delete_at timestamp with time zone,
  is_scheduled boolean,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  distance_meters double precision
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    b.id,
    b.user_id,
    b.video_url,
    b.thumbnail_url,
    b.latitude,
    b.longitude,
    b.title,
    b.description,
    b.duration,
    b.views_count,
    b.is_public,
    b.visibility,
    b.scheduled_at,
    b.delete_at,
    b.is_scheduled,
    b.created_at,
    b.updated_at,
    (
      6371000 * acos(
        cos(radians(user_lat)) *
        cos(radians(b.latitude)) *
        cos(radians(b.longitude) - radians(user_lng)) +
        sin(radians(user_lat)) *
        sin(radians(b.latitude))
      )
    ) AS distance_meters
  FROM blips b
  WHERE
    -- Only show blips that are not scheduled or have passed their scheduled time
    (b.scheduled_at IS NULL OR b.scheduled_at <= NOW())
    -- Don't show blips that have reached their delete time
    AND (b.delete_at IS NULL OR b.delete_at > NOW())
  ORDER BY distance_meters;
END;
$$ LANGUAGE plpgsql;

-- Create a function to auto-delete expired blips (can be called by a cron job)
CREATE OR REPLACE FUNCTION delete_expired_blips()
RETURNS void AS $$
BEGIN
  DELETE FROM blips
  WHERE delete_at IS NOT NULL
    AND delete_at <= NOW();
END;
$$ LANGUAGE plpgsql;

-- Set up RLS (Row Level Security) policy for friends_only blips
-- This assumes you have a friend_requests table with accepted friends

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view public blips" ON blips;
DROP POLICY IF EXISTS "Users can view their own blips" ON blips;
DROP POLICY IF EXISTS "Users can view friends only blips from friends" ON blips;
DROP POLICY IF EXISTS "Users can insert their own blips" ON blips;
DROP POLICY IF EXISTS "Users can update their own blips" ON blips;
DROP POLICY IF EXISTS "Users can delete their own blips" ON blips;

-- Create new policies
CREATE POLICY "Users can view public blips" ON blips
  FOR SELECT
  USING (
    visibility = 'public'
    AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    AND (delete_at IS NULL OR delete_at > NOW())
  );

CREATE POLICY "Users can view their own blips" ON blips
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view friends only blips from friends" ON blips
  FOR SELECT
  USING (
    visibility = 'friends_only'
    AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    AND (delete_at IS NULL OR delete_at > NOW())
    AND (
      -- Check if requesting user is friends with the blip owner
      EXISTS (
        SELECT 1 FROM friend_requests
        WHERE status = 'accepted'
        AND (
          (sender_id = auth.uid() AND receiver_id = blips.user_id)
          OR
          (receiver_id = auth.uid() AND sender_id = blips.user_id)
        )
      )
    )
  );

CREATE POLICY "Users can insert their own blips" ON blips
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update their own blips" ON blips
  FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Users can delete their own blips" ON blips
  FOR DELETE
  USING (auth.uid() = user_id);
