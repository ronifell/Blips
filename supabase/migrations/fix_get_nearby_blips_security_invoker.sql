-- Change get_nearby_blips to use SECURITY INVOKER instead of SECURITY DEFINER
-- This will make it use the caller's permissions and RLS policies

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
LANGUAGE plpgsql
SECURITY INVOKER  -- Use caller's permissions instead of function owner's
AS $$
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
    -- No need for privacy logic here - RLS policies will handle it
  ORDER BY distance_meters
  LIMIT 1000;
END;
$$;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION get_nearby_blips(double precision, double precision, double precision) TO authenticated;
GRANT EXECUTE ON FUNCTION get_nearby_blips(double precision, double precision, double precision) TO anon;
