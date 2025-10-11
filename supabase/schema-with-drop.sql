-- Blipss Database Schema
-- Run this in your Supabase SQL Editor: https://app.supabase.com

-- Drop existing function first to avoid conflicts
DROP FUNCTION IF EXISTS get_nearby_blips(double precision, double precision, integer);

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Enable PostGIS for location features (optional, for future geo queries)
CREATE EXTENSION IF NOT EXISTS postgis;

-- Users table (extends Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  display_name TEXT,
  avatar_url TEXT,
  bio TEXT,
  location TEXT,
  is_verified BOOLEAN DEFAULT false,
  push_token TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Blips table
CREATE TABLE IF NOT EXISTS public.blips (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(POINT, 4326), -- PostGIS point for geo queries
  title TEXT,
  description TEXT,
  duration INTEGER, -- video duration in seconds
  views_count INTEGER DEFAULT 0,
  is_public BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Followers table (for future follower-only visibility)
CREATE TABLE IF NOT EXISTS public.followers (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  follower_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  following_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(follower_id, following_id)
);

-- Blip views table (track who viewed what)
CREATE TABLE IF NOT EXISTS public.blip_views (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  blip_id UUID REFERENCES public.blips(id) ON DELETE CASCADE NOT NULL,
  viewer_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Blip likes table (track who liked what)
CREATE TABLE IF NOT EXISTS public.blip_likes (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  blip_id UUID REFERENCES public.blips(id) ON DELETE CASCADE NOT NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(blip_id, user_id)
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_blips_user_id ON public.blips(user_id);
CREATE INDEX IF NOT EXISTS idx_blips_location ON public.blips USING GIST(location);
CREATE INDEX IF NOT EXISTS idx_blips_created_at ON public.blips(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_followers_follower_id ON public.followers(follower_id);
CREATE INDEX IF NOT EXISTS idx_followers_following_id ON public.followers(following_id);
CREATE INDEX IF NOT EXISTS idx_blip_likes_blip_id ON public.blip_likes(blip_id);
CREATE INDEX IF NOT EXISTS idx_blip_likes_user_id ON public.blip_likes(user_id);

-- Function to automatically update location geography from lat/lng
CREATE OR REPLACE FUNCTION update_blip_location()
RETURNS TRIGGER AS $$
BEGIN
  NEW.location = ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update location on insert/update
DROP TRIGGER IF EXISTS trigger_update_blip_location ON public.blips;
CREATE TRIGGER trigger_update_blip_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON public.blips
  FOR EACH ROW
  EXECUTE FUNCTION update_blip_location();

-- Function to get blips within radius (in meters)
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
  distance_meters DOUBLE PRECISION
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
      b.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) as distance_meters
  FROM public.blips b
  WHERE
    b.is_public = true
    AND ST_DWithin(
      b.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_meters
    )
  ORDER BY distance_meters ASC;
END;
$$ LANGUAGE plpgsql;

-- Enable Row Level Security (RLS)
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blip_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blip_likes ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view all profiles" ON public.users;
DROP POLICY IF EXISTS "Users can update own profile" ON public.users;
DROP POLICY IF EXISTS "Users can insert own profile" ON public.users;
DROP POLICY IF EXISTS "Public blips are viewable by everyone" ON public.blips;
DROP POLICY IF EXISTS "Users can insert own blips" ON public.blips;
DROP POLICY IF EXISTS "Users can update own blips" ON public.blips;
DROP POLICY IF EXISTS "Users can delete own blips" ON public.blips;
DROP POLICY IF EXISTS "Users can view their followers" ON public.followers;
DROP POLICY IF EXISTS "Users can follow others" ON public.followers;
DROP POLICY IF EXISTS "Users can unfollow" ON public.followers;
DROP POLICY IF EXISTS "Users can view their own views" ON public.blip_views;
DROP POLICY IF EXISTS "Users can insert views" ON public.blip_views;
DROP POLICY IF EXISTS "Anyone can view blip likes" ON public.blip_likes;
DROP POLICY IF EXISTS "Users can insert own likes" ON public.blip_likes;
DROP POLICY IF EXISTS "Users can delete own likes" ON public.blip_likes;

-- RLS Policies for users
CREATE POLICY "Users can view all profiles" ON public.users
  FOR SELECT USING (true);

CREATE POLICY "Users can update own profile" ON public.users
  FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Users can insert own profile" ON public.users
  FOR INSERT WITH CHECK (auth.uid() = id);

-- RLS Policies for blips
CREATE POLICY "Public blips are viewable by everyone" ON public.blips
  FOR SELECT USING (is_public = true);

CREATE POLICY "Users can insert own blips" ON public.blips
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update own blips" ON public.blips
  FOR UPDATE USING (auth.uid() = user_id);

CREATE POLICY "Users can delete own blips" ON public.blips
  FOR DELETE USING (auth.uid() = user_id);

-- RLS Policies for followers
CREATE POLICY "Users can view their followers" ON public.followers
  FOR SELECT USING (auth.uid() = following_id OR auth.uid() = follower_id);

CREATE POLICY "Users can follow others" ON public.followers
  FOR INSERT WITH CHECK (auth.uid() = follower_id);

CREATE POLICY "Users can unfollow" ON public.followers
  FOR DELETE USING (auth.uid() = follower_id);

-- RLS Policies for blip views
CREATE POLICY "Users can view their own views" ON public.blip_views
  FOR SELECT USING (auth.uid() = viewer_id);

CREATE POLICY "Users can insert views" ON public.blip_views
  FOR INSERT WITH CHECK (auth.uid() = viewer_id);

-- RLS Policies for blip likes
CREATE POLICY "Anyone can view blip likes" ON public.blip_likes
  FOR SELECT USING (true);

CREATE POLICY "Users can insert own likes" ON public.blip_likes
  FOR INSERT WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can delete own likes" ON public.blip_likes
  FOR DELETE USING (auth.uid() = user_id);

-- Create storage bucket for videos
INSERT INTO storage.buckets (id, name, public)
VALUES ('blip-videos', 'blip-videos', true)
ON CONFLICT (id) DO NOTHING;

-- Drop existing storage policies
DROP POLICY IF EXISTS "Anyone can view blip videos" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated users can upload videos" ON storage.objects;
DROP POLICY IF EXISTS "Users can update own videos" ON storage.objects;
DROP POLICY IF EXISTS "Users can delete own videos" ON storage.objects;

-- Storage policies for videos
CREATE POLICY "Anyone can view blip videos" ON storage.objects
  FOR SELECT USING (bucket_id = 'blip-videos');

CREATE POLICY "Authenticated users can upload videos" ON storage.objects
  FOR INSERT WITH CHECK (
    bucket_id = 'blip-videos'
    AND auth.role() = 'authenticated'
  );

CREATE POLICY "Users can update own videos" ON storage.objects
  FOR UPDATE USING (
    bucket_id = 'blip-videos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );

CREATE POLICY "Users can delete own videos" ON storage.objects
  FOR DELETE USING (
    bucket_id = 'blip-videos'
    AND auth.uid()::text = (storage.foldername(name))[1]
  );
