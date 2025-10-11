-- Complete Blipss Database Schema Deployment
-- Run this in Supabase Dashboard -> SQL Editor

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

-- Function to get nearby blips (REQUIRED FOR APP TO WORK)
CREATE OR REPLACE FUNCTION get_nearby_blips(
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
      radius_meters
    )
    -- Only show non-scheduled or scheduled blips that are now active
    AND (b.is_scheduled = false OR (b.is_scheduled = true AND b.scheduled_at <= NOW()))
    -- Don't show expired blips
    AND (b.delete_at IS NULL OR b.delete_at > NOW())
  ORDER BY distance_meters ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Disable RLS on blips table (as shown in your Security Advisor)
ALTER TABLE public.blips DISABLE ROW LEVEL SECURITY;

-- Disable RLS on users table
ALTER TABLE public.users DISABLE ROW LEVEL SECURITY;

-- Verify the function was created
SELECT proname, prosrc
FROM pg_proc
WHERE proname = 'get_nearby_blips';
