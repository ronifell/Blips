-- Drop and recreate with SECURITY INVOKER to bypass RLS issues
DROP FUNCTION IF EXISTS get_nearby_blips(double precision, double precision, double precision);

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
)
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  current_user_id uuid;
BEGIN
  -- Get current user ID (will be null for anon)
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
        LEAST(1.0,
          cos(radians(user_lat)) *
          cos(radians(b.latitude)) *
          cos(radians(b.longitude) - radians(user_lng)) +
          sin(radians(user_lat)) *
          sin(radians(b.latitude))
        )
      )
    ) AS distance_meters
  FROM blips b
  WHERE
    (b.scheduled_at IS NULL OR b.scheduled_at <= NOW())
    AND (
      b.user_id = current_user_id
      OR b.is_public = true
      OR (
        b.friends_only = true
        AND current_user_id IS NOT NULL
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
  ORDER BY distance_meters
  LIMIT 1000;
END;
$$;

-- Grant execute permission to authenticated and anon users
GRANT EXECUTE ON FUNCTION get_nearby_blips(double precision, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION get_nearby_blips(double precision, double precision, double precision) TO anon;
