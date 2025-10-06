-- Fix get_nearby_blips function overloading conflict
-- Drop both versions and create only one consistent version

DROP FUNCTION IF EXISTS public.get_nearby_blips(double precision, double precision, double precision);
DROP FUNCTION IF EXISTS public.get_nearby_blips(double precision, double precision, integer);

-- Create single consistent version with INTEGER for radius
CREATE OR REPLACE FUNCTION public.get_nearby_blips(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_meters INTEGER DEFAULT 10000
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  video_url TEXT,
  thumbnail_url TEXT,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  title TEXT,
  description TEXT,
  duration INTEGER,
  views_count INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  distance_meters DOUBLE PRECISION,
  visibility TEXT,
  scheduled_at TIMESTAMP WITH TIME ZONE,
  is_scheduled BOOLEAN,
  delete_at TIMESTAMP WITH TIME ZONE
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
    b.created_at,
    ST_Distance(
      ST_SetSRID(ST_MakePoint(b.longitude, b.latitude), 4326)::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) as distance_meters,
    b.visibility,
    b.scheduled_at,
    b.is_scheduled,
    b.delete_at
  FROM public.blips b
  WHERE
    ST_DWithin(
      ST_SetSRID(ST_MakePoint(b.longitude, b.latitude), 4326)::geography,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_meters::double precision
    )
    AND (b.is_scheduled = false OR (b.is_scheduled = true AND b.scheduled_at <= NOW()))
    AND (b.delete_at IS NULL OR b.delete_at > NOW())
  ORDER BY distance_meters ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.get_nearby_blips(double precision, double precision, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_nearby_blips(double precision, double precision, integer) TO anon;
