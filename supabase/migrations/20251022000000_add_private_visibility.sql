-- Add 'private' to the visibility column CHECK constraint
--
-- Problem: The visibility column only allowed 'public' and 'friends_only' values,
-- but the app has a "Make Private" feature that needs 'private' visibility.
--
-- Solution: Drop the old CHECK constraint and add a new one that includes 'private'

-- Drop the existing CHECK constraint
ALTER TABLE blips
DROP CONSTRAINT IF EXISTS blips_visibility_check;

-- Add new CHECK constraint that includes 'private'
ALTER TABLE blips
ADD CONSTRAINT blips_visibility_check
CHECK (visibility IN ('public', 'friends_only', 'private'));

-- Add RLS policy for private blips (only visible to owner)
-- Note: "Users can view their own blips" policy already handles this,
-- but we're adding it explicitly for clarity
DROP POLICY IF EXISTS "Users can view private blips" ON blips;

CREATE POLICY "Users can view private blips" ON blips
  FOR SELECT
  USING (
    visibility = 'private'
    AND auth.uid() = user_id
    AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    AND (delete_at IS NULL OR delete_at > NOW())
  );

-- ============================================================================
-- VERIFICATION
-- ============================================================================

-- After running this migration, verify with:
-- SELECT constraint_name, check_clause
-- FROM information_schema.check_constraints
-- WHERE constraint_schema = 'public' AND constraint_name = 'blips_visibility_check';
--
-- Expected: CHECK (visibility IN ('public', 'friends_only', 'private'))
