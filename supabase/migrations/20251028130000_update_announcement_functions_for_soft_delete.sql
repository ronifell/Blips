-- ============================================================================
-- UPDATE ANNOUNCEMENT FUNCTIONS FOR SOFT DELETE
-- ============================================================================
-- Updates get_announcements_near_location to exclude soft-deleted announcements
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
    -- Not soft-deleted (ADDED FOR SOFT DELETE SUPPORT)
    a.deleted_at IS NULL

    -- Not expired
    AND a.expires_at > NOW()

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

COMMENT ON FUNCTION get_announcements_near_location IS 'Returns active, non-deleted announcements near a location, filtered by visibility and blocks';
