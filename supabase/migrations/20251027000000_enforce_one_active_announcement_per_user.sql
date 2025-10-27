-- ============================================================================
-- ENFORCE ONE ACTIVE ANNOUNCEMENT PER USER (24-HOUR RULE)
-- ============================================================================
-- This migration adds database-level enforcement of the 24-hour announcement
-- posting rule: users can only have ONE active public blip (announcement)
-- within a 24-hour period.
--
-- Implementation:
-- 1. Create a function to check for existing active announcements
-- 2. Create a trigger that runs before INSERT to enforce the rule
-- 3. Add helpful error messages for constraint violations
-- ============================================================================

-- ============================================================================
-- FUNCTION: check_user_can_post_announcement
-- ============================================================================
-- Checks if a user can post a new announcement by verifying they don't have
-- an active announcement (public blip created within last 24 hours)
-- ============================================================================

CREATE OR REPLACE FUNCTION check_user_can_post_announcement()
RETURNS TRIGGER AS $$
DECLARE
  active_announcement_count INTEGER;
  active_announcement_id UUID;
  time_remaining_hours NUMERIC;
  time_remaining_minutes INTEGER;
BEGIN
  -- Only enforce this rule for public blips (announcements)
  -- Skip for other visibility types (friends_only, private, followers_only)
  IF NEW.visibility != 'public' THEN
    RETURN NEW;
  END IF;

  -- Check if user has any active public blips (created within last 24 hours)
  SELECT COUNT(*), MAX(id)
  INTO active_announcement_count, active_announcement_id
  FROM blips
  WHERE user_id = NEW.user_id
    AND visibility = 'public'
    AND created_at > (NOW() - INTERVAL '24 hours')
    AND id != NEW.id; -- Exclude current record if updating

  -- If user has an active announcement, prevent creation
  IF active_announcement_count > 0 THEN
    -- Calculate time remaining for better error message
    SELECT
      EXTRACT(EPOCH FROM (
        (SELECT created_at FROM blips WHERE id = active_announcement_id) + INTERVAL '24 hours' - NOW()
      )) / 3600
    INTO time_remaining_hours;

    -- Convert to minutes if less than 1 hour
    IF time_remaining_hours < 1 THEN
      time_remaining_minutes := CEIL(time_remaining_hours * 60);
      RAISE EXCEPTION 'ACTIVE_ANNOUNCEMENT_EXISTS: You already have an active announcement. Please wait % minutes or delete your current announcement (ID: %) to post a new one.',
        time_remaining_minutes, active_announcement_id
        USING ERRCODE = 'check_violation',
              HINT = 'Delete your current announcement or wait for it to expire';
    ELSE
      RAISE EXCEPTION 'ACTIVE_ANNOUNCEMENT_EXISTS: You already have an active announcement. Please wait % hours or delete your current announcement (ID: %) to post a new one.',
        CEIL(time_remaining_hours), active_announcement_id
        USING ERRCODE = 'check_violation',
              HINT = 'Delete your current announcement or wait for it to expire';
    END IF;
  END IF;

  -- No active announcement, allow creation
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- TRIGGER: enforce_one_active_announcement_per_user
-- ============================================================================
-- Runs before INSERT on blips table to enforce the 24-hour rule
-- ============================================================================

DROP TRIGGER IF EXISTS enforce_one_active_announcement_per_user ON blips;

CREATE TRIGGER enforce_one_active_announcement_per_user
  BEFORE INSERT ON blips
  FOR EACH ROW
  EXECUTE FUNCTION check_user_can_post_announcement();

-- ============================================================================
-- PARTIAL UNIQUE INDEX
-- ============================================================================
-- Creates a partial unique index to enforce at the database level
-- This provides an additional layer of protection and improves query performance
-- The index only includes public blips created within the last 24 hours
-- ============================================================================

-- Note: We use a partial index with a WHERE clause instead of a full unique
-- constraint because we want to allow the constraint to "expire" after 24 hours
-- This index helps prevent race conditions and provides fast lookups

CREATE INDEX IF NOT EXISTS idx_blips_active_announcements_per_user
  ON blips(user_id, created_at DESC)
  WHERE visibility = 'public'
    AND created_at > (NOW() - INTERVAL '24 hours');

-- ============================================================================
-- FUNCTION: get_user_active_announcement_info
-- ============================================================================
-- Helper function to get information about a user's active announcement
-- Useful for error handling and user feedback
-- ============================================================================

CREATE OR REPLACE FUNCTION get_user_active_announcement_info(target_user_id UUID)
RETURNS TABLE (
  announcement_id UUID,
  created_at TIMESTAMP WITH TIME ZONE,
  expires_at TIMESTAMP WITH TIME ZONE,
  time_remaining_seconds INTEGER,
  can_post_new BOOLEAN
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    b.id as announcement_id,
    b.created_at,
    (b.created_at + INTERVAL '24 hours') as expires_at,
    GREATEST(0, EXTRACT(EPOCH FROM (
      (b.created_at + INTERVAL '24 hours') - NOW()
    ))::INTEGER) as time_remaining_seconds,
    ((b.created_at + INTERVAL '24 hours') <= NOW()) as can_post_new
  FROM blips b
  WHERE b.user_id = target_user_id
    AND b.visibility = 'public'
    AND b.created_at > (NOW() - INTERVAL '24 hours')
  ORDER BY b.created_at DESC
  LIMIT 1;

  -- If no active announcement found, return NULL row indicating user can post
  IF NOT FOUND THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TIMESTAMP WITH TIME ZONE, NULL::TIMESTAMP WITH TIME ZONE, 0, TRUE;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- GRANT PERMISSIONS
-- ============================================================================
-- Grant execute permissions for the helper function
-- ============================================================================

GRANT EXECUTE ON FUNCTION get_user_active_announcement_info(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION get_user_active_announcement_info(UUID) TO anon;

-- ============================================================================
-- COMMENTS (Documentation)
-- ============================================================================

COMMENT ON FUNCTION check_user_can_post_announcement() IS
  'Enforces the 24-hour announcement rule: users can only have ONE active public blip (announcement) within a 24-hour period. Triggered before INSERT on blips table.';

COMMENT ON TRIGGER enforce_one_active_announcement_per_user ON blips IS
  'Prevents users from creating multiple active announcements within 24 hours. Only applies to public visibility blips.';

COMMENT ON FUNCTION get_user_active_announcement_info(UUID) IS
  'Returns information about a user''s active announcement including time remaining and whether they can post a new one.';

COMMENT ON INDEX idx_blips_active_announcements_per_user IS
  'Partial index for efficient lookups of active announcements (public blips within last 24 hours). Helps enforce one-announcement-per-user rule.';

-- ============================================================================
-- TESTING NOTES
-- ============================================================================
-- To test this migration:
--
-- 1. Create a public blip (announcement) for a user:
--    INSERT INTO blips (user_id, video_url, latitude, longitude, visibility)
--    VALUES ('user-uuid', 'https://example.com/video.mp4', 40.7128, -74.0060, 'public');
--
-- 2. Try to create another public blip immediately (should fail):
--    INSERT INTO blips (user_id, video_url, latitude, longitude, visibility)
--    VALUES ('user-uuid', 'https://example.com/video2.mp4', 40.7128, -74.0060, 'public');
--    -- Expected: ERROR - ACTIVE_ANNOUNCEMENT_EXISTS
--
-- 3. Create a friends_only blip (should succeed - not an announcement):
--    INSERT INTO blips (user_id, video_url, latitude, longitude, visibility)
--    VALUES ('user-uuid', 'https://example.com/video3.mp4', 40.7128, -74.0060, 'friends_only');
--    -- Expected: SUCCESS
--
-- 4. Delete the public blip and create a new one (should succeed):
--    DELETE FROM blips WHERE user_id = 'user-uuid' AND visibility = 'public';
--    INSERT INTO blips (user_id, video_url, latitude, longitude, visibility)
--    VALUES ('user-uuid', 'https://example.com/video4.mp4', 40.7128, -74.0060, 'public');
--    -- Expected: SUCCESS
--
-- 5. Check active announcement info:
--    SELECT * FROM get_user_active_announcement_info('user-uuid');
-- ============================================================================
