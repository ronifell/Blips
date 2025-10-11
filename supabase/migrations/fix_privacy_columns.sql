-- Add missing privacy columns to blips table
ALTER TABLE blips
ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS friends_only BOOLEAN DEFAULT false;

-- Update get_nearby_blips to respect privacy settings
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
  friends_only boolean,
  scheduled_at timestamp with time zone,
  created_at timestamp with time zone,
  updated_at timestamp with time zone,
  distance_meters double precision
) AS $$
DECLARE
  current_user_id uuid;
BEGIN
  -- Get the current authenticated user ID
  current_user_id := auth.uid();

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
    b.friends_only,
    b.scheduled_at,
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
    -- Privacy filtering:
    AND (
      -- Own blips: always visible
      b.user_id = current_user_id
      OR
      -- Public blips: visible to everyone
      b.is_public = true
      OR
      -- Friends-only blips: visible to friends
      (
        b.friends_only = true
        AND EXISTS (
          SELECT 1 FROM friend_requests fr
          WHERE fr.status = 'accepted'
          AND (
            (fr.sender_id = current_user_id AND fr.receiver_id = b.user_id)
            OR
            (fr.receiver_id = current_user_id AND fr.sender_id = b.user_id)
          )
        )
      )
    )
  ORDER BY distance_meters;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Add indexes for better performance
CREATE INDEX IF NOT EXISTS idx_blips_scheduled_at
ON blips(user_id, scheduled_at)
WHERE scheduled_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_blips_friends_only
ON blips(friends_only)
WHERE friends_only = true;

CREATE INDEX IF NOT EXISTS idx_blips_privacy
ON blips(user_id, is_public, friends_only);
