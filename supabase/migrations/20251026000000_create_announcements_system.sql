-- ============================================================================
-- ANNOUNCEMENTS (EXPLORE POSTS) SYSTEM
-- ============================================================================
-- This migration creates a comprehensive announcement system with:
-- - 24-hour auto-deletion
-- - View tracking
-- - Visibility controls (public/followers_only)
-- - Location-based discovery
-- - RLS policies for privacy
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS postgis;

-- ============================================================================
-- TABLE: announcements
-- ============================================================================
-- Main table storing announcement posts (stories/explore content)
-- Announcements automatically expire after 24 hours via expires_at timestamp
-- ============================================================================

CREATE TABLE IF NOT EXISTS announcements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'followers_only')),

  -- Location fields (inherited from blips pattern)
  latitude DOUBLE PRECISION NOT NULL,
  longitude DOUBLE PRECISION NOT NULL,
  location GEOGRAPHY(POINT, 4326), -- PostGIS point for efficient geo queries

  -- Metadata
  views_count INTEGER DEFAULT 0,

  -- Timestamps
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  expires_at TIMESTAMP WITH TIME ZONE DEFAULT (NOW() + INTERVAL '24 hours'),

  -- Constraints
  CONSTRAINT valid_visibility CHECK (visibility IN ('public', 'followers_only'))
);

-- ============================================================================
-- TABLE: announcement_views
-- ============================================================================
-- Track which users have viewed which announcements
-- Enables "viewed" indicators and analytics
-- ============================================================================

CREATE TABLE IF NOT EXISTS announcement_views (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  announcement_id UUID NOT NULL REFERENCES announcements(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  -- Ensure each user can only view an announcement once (prevents duplicate tracking)
  UNIQUE(announcement_id, viewer_id)
);

-- ============================================================================
-- INDEXES FOR PERFORMANCE
-- ============================================================================

-- Announcements indexes
CREATE INDEX IF NOT EXISTS idx_announcements_user_id ON announcements(user_id);
CREATE INDEX IF NOT EXISTS idx_announcements_expires_at ON announcements(expires_at);
CREATE INDEX IF NOT EXISTS idx_announcements_visibility ON announcements(visibility);
CREATE INDEX IF NOT EXISTS idx_announcements_created_at ON announcements(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_announcements_location ON announcements USING GIST(location);

-- Composite index for common query pattern (active announcements)
-- Note: Cannot use NOW() in index predicate as it's not IMMUTABLE
-- Just index on expires_at and visibility without WHERE clause
CREATE INDEX IF NOT EXISTS idx_announcements_active
  ON announcements(expires_at, visibility);

-- Announcement views indexes
CREATE INDEX IF NOT EXISTS idx_announcement_views_announcement_id ON announcement_views(announcement_id);
CREATE INDEX IF NOT EXISTS idx_announcement_views_viewer_id ON announcement_views(viewer_id);
CREATE INDEX IF NOT EXISTS idx_announcement_views_viewed_at ON announcement_views(viewed_at DESC);

-- ============================================================================
-- TRIGGER: Auto-update location geography from lat/lng
-- ============================================================================
-- Automatically converts latitude/longitude to PostGIS geography point
-- Enables efficient spatial queries using ST_DWithin
-- ============================================================================

CREATE OR REPLACE FUNCTION update_announcement_location()
RETURNS TRIGGER AS $$
BEGIN
  NEW.location = ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_update_announcement_location ON announcements;
CREATE TRIGGER trigger_update_announcement_location
  BEFORE INSERT OR UPDATE OF latitude, longitude ON announcements
  FOR EACH ROW
  EXECUTE FUNCTION update_announcement_location();

-- ============================================================================
-- TRIGGER: Increment views_count when view is recorded
-- ============================================================================
-- Automatically updates the views_count denormalized counter
-- Provides fast access to view counts without counting rows
-- ============================================================================

CREATE OR REPLACE FUNCTION increment_announcement_views_count()
RETURNS TRIGGER AS $$
BEGIN
  UPDATE announcements
  SET views_count = views_count + 1
  WHERE id = NEW.announcement_id;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_increment_announcement_views ON announcement_views;
CREATE TRIGGER trigger_increment_announcement_views
  AFTER INSERT ON announcement_views
  FOR EACH ROW
  EXECUTE FUNCTION increment_announcement_views_count();

-- ============================================================================
-- FUNCTION: get_announcements_near_location
-- ============================================================================
-- Retrieves active announcements near a given location
-- Filters by:
--   - Distance (within radius)
--   - Expiration (not expired)
--   - Visibility (public or followers_only from people user follows)
--   - Blocked users (excluded)
-- ============================================================================

CREATE OR REPLACE FUNCTION get_announcements_near_location(
  user_lat DOUBLE PRECISION,
  user_lng DOUBLE PRECISION,
  radius_meters INTEGER DEFAULT 32186, -- 20 miles = 32,186 meters
  requesting_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT,
  is_verified BOOLEAN,
  video_url TEXT,
  thumbnail_url TEXT,
  visibility TEXT,
  views_count INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  expires_at TIMESTAMP WITH TIME ZONE,
  distance_meters DOUBLE PRECISION,
  has_viewed BOOLEAN
)
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.id,
    a.user_id,
    u.username,
    u.display_name,
    u.avatar_url,
    u.is_verified,
    a.video_url,
    a.thumbnail_url,
    a.visibility,
    a.views_count,
    a.created_at,
    a.expires_at,
    ST_Distance(
      a.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
    ) as distance_meters,
    -- Check if requesting user has viewed this announcement
    CASE
      WHEN requesting_user_id IS NOT NULL THEN
        EXISTS (
          SELECT 1 FROM announcement_views av
          WHERE av.announcement_id = a.id
            AND av.viewer_id = requesting_user_id
        )
      ELSE false
    END as has_viewed
  FROM announcements a
  INNER JOIN users u ON u.id = a.user_id
  WHERE
    -- Not expired
    a.expires_at > NOW()

    -- Within distance radius
    AND ST_DWithin(
      a.location,
      ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
      radius_meters
    )

    -- Visibility logic
    AND (
      -- Public announcements visible to all
      a.visibility = 'public'

      -- Followers-only announcements visible if user follows the creator
      OR (
        a.visibility = 'followers_only'
        AND requesting_user_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM followers f
          WHERE f.follower_id = requesting_user_id
            AND f.following_id = a.user_id
        )
      )

      -- User can always see their own announcements
      OR (requesting_user_id IS NOT NULL AND a.user_id = requesting_user_id)
    )

    -- Exclude blocked users (both directions)
    AND (
      requesting_user_id IS NULL
      OR (
        -- User hasn't blocked the announcement creator
        NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE b.blocker_id = requesting_user_id
            AND b.blocked_id = a.user_id
        )
        -- Announcement creator hasn't blocked the user
        AND NOT EXISTS (
          SELECT 1 FROM blocks b
          WHERE b.blocker_id = a.user_id
            AND b.blocked_id = requesting_user_id
        )
      )
    )

    -- Exclude banned users
    AND u.is_banned = false

  ORDER BY a.created_at DESC;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- FUNCTION: get_user_active_announcements
-- ============================================================================
-- Get active announcements for a specific user (for story ring UI)
-- Returns the most recent active announcement for the user
-- ============================================================================

CREATE OR REPLACE FUNCTION get_user_active_announcements(
  target_user_id UUID,
  requesting_user_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  user_id UUID,
  video_url TEXT,
  thumbnail_url TEXT,
  visibility TEXT,
  views_count INTEGER,
  created_at TIMESTAMP WITH TIME ZONE,
  expires_at TIMESTAMP WITH TIME ZONE,
  has_viewed BOOLEAN
)
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT
    a.id,
    a.user_id,
    a.video_url,
    a.thumbnail_url,
    a.visibility,
    a.views_count,
    a.created_at,
    a.expires_at,
    -- Check if requesting user has viewed this announcement
    CASE
      WHEN requesting_user_id IS NOT NULL THEN
        EXISTS (
          SELECT 1 FROM announcement_views av
          WHERE av.announcement_id = a.id
            AND av.viewer_id = requesting_user_id
        )
      ELSE false
    END as has_viewed
  FROM announcements a
  WHERE
    a.user_id = target_user_id
    AND a.expires_at > NOW()

    -- Visibility check
    AND (
      a.visibility = 'public'
      OR (
        a.visibility = 'followers_only'
        AND requesting_user_id IS NOT NULL
        AND EXISTS (
          SELECT 1 FROM followers f
          WHERE f.follower_id = requesting_user_id
            AND f.following_id = a.user_id
        )
      )
      OR (requesting_user_id IS NOT NULL AND a.user_id = requesting_user_id)
    )
  ORDER BY a.created_at DESC;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- FUNCTION: delete_expired_announcements
-- ============================================================================
-- Deletes announcements that have passed their expiration time
-- Should be called by a cron job (see setup instructions)
-- Returns count of deleted announcements
-- ============================================================================

CREATE OR REPLACE FUNCTION delete_expired_announcements()
RETURNS INTEGER
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  -- Delete expired announcements
  WITH deleted AS (
    DELETE FROM announcements
    WHERE expires_at <= NOW()
    RETURNING id
  )
  SELECT COUNT(*) INTO deleted_count FROM deleted;

  -- Log the deletion (optional, for monitoring)
  IF deleted_count > 0 THEN
    RAISE NOTICE 'Deleted % expired announcements at %', deleted_count, NOW();
  END IF;

  RETURN deleted_count;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- ROW LEVEL SECURITY (RLS) POLICIES
-- ============================================================================

-- Enable RLS
ALTER TABLE announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE announcement_views ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- RLS POLICIES: announcements
-- ============================================================================

-- SELECT: Users can view non-expired announcements based on visibility rules
CREATE POLICY "Users can view announcements based on visibility"
  ON announcements FOR SELECT
  USING (
    -- Not expired
    expires_at > NOW()

    AND (
      -- Public announcements visible to all
      visibility = 'public'

      -- Followers-only visible to followers
      OR (
        visibility = 'followers_only'
        AND EXISTS (
          SELECT 1 FROM followers
          WHERE follower_id = auth.uid()
            AND following_id = user_id
        )
      )

      -- Users can always see their own announcements
      OR user_id = auth.uid()
    )
  );

-- INSERT: Users can create their own announcements
CREATE POLICY "Users can insert their own announcements"
  ON announcements FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- UPDATE: Users can update their own announcements (e.g., to change visibility)
CREATE POLICY "Users can update their own announcements"
  ON announcements FOR UPDATE
  USING (auth.uid() = user_id);

-- DELETE: Users can delete their own announcements
CREATE POLICY "Users can delete their own announcements"
  ON announcements FOR DELETE
  USING (auth.uid() = user_id);

-- ============================================================================
-- RLS POLICIES: announcement_views
-- ============================================================================

-- SELECT: Users can view their own view history
CREATE POLICY "Users can view their own view history"
  ON announcement_views FOR SELECT
  USING (auth.uid() = viewer_id);

-- INSERT: Users can record views for themselves
CREATE POLICY "Users can record their own views"
  ON announcement_views FOR INSERT
  WITH CHECK (auth.uid() = viewer_id);

-- ============================================================================
-- CRON JOB SETUP (for auto-deletion)
-- ============================================================================
-- This section sets up automatic deletion of expired announcements
-- Requires pg_cron extension (enabled in Supabase by default)
-- ============================================================================

-- Enable pg_cron extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule deletion of expired announcements every 5 minutes
-- This ensures announcements are deleted shortly after expiration
SELECT cron.schedule(
  'delete-expired-announcements',  -- job name
  '*/5 * * * *',                    -- cron schedule: every 5 minutes
  $$SELECT delete_expired_announcements();$$  -- SQL to execute
);

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================
-- Grant necessary permissions for the scheduled function to work
-- ============================================================================

-- Grant execute on the function to the authenticated role
GRANT EXECUTE ON FUNCTION delete_expired_announcements() TO authenticated;
GRANT EXECUTE ON FUNCTION get_announcements_near_location(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_active_announcements(UUID, UUID) TO authenticated;

-- Grant execute to anon role for unauthenticated access (public announcements only)
GRANT EXECUTE ON FUNCTION get_announcements_near_location(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, UUID) TO anon;
GRANT EXECUTE ON FUNCTION get_user_active_announcements(UUID, UUID) TO anon;

-- ============================================================================
-- COMMENTS (Documentation)
-- ============================================================================

COMMENT ON TABLE announcements IS 'Stores 24-hour ephemeral announcements (explore posts/stories)';
COMMENT ON TABLE announcement_views IS 'Tracks which users have viewed which announcements';
COMMENT ON FUNCTION delete_expired_announcements() IS 'Deletes announcements past their 24-hour expiration. Called by cron job every 5 minutes.';
COMMENT ON FUNCTION get_announcements_near_location(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER, UUID) IS 'Returns active announcements near a location, filtered by visibility and blocks';
COMMENT ON FUNCTION get_user_active_announcements(UUID, UUID) IS 'Returns active announcements for a specific user (for story ring UI)';
