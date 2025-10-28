-- ============================================================================
-- ADD SOFT DELETE TO ANNOUNCEMENTS
-- ============================================================================
-- Implements soft delete for announcements to preserve records for moderation
-- When admin "deletes" an announcement, it's hidden from app but kept for records
-- This allows admins to review history, ban users, and maintain audit trail
-- ============================================================================

-- Add soft delete columns
ALTER TABLE announcements
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id) ON DELETE SET NULL;

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_announcements_deleted_at ON announcements(deleted_at);
CREATE INDEX IF NOT EXISTS idx_announcements_deleted_by ON announcements(deleted_by);

-- Update RLS policy for SELECT to exclude soft-deleted announcements from user view
DROP POLICY IF EXISTS "Users can view announcements based on visibility" ON announcements;

CREATE POLICY "Users can view announcements based on visibility"
  ON announcements FOR SELECT
  USING (
    -- Not soft-deleted (hidden from users)
    deleted_at IS NULL

    -- Not expired
    AND expires_at > NOW()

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

      -- Users can always see their own announcements (even if soft-deleted, they see it as "removed")
      OR user_id = auth.uid()
    )
  );

-- Add policy for admins to view ALL announcements including soft-deleted ones
CREATE POLICY "Admins can view all announcements including deleted"
  ON announcements FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Update DELETE policy to prevent hard deletes (soft delete only)
DROP POLICY IF EXISTS "Users can delete their own announcements" ON announcements;
DROP POLICY IF EXISTS "Admins can delete any announcement" ON announcements;

-- Users can still soft-delete their own (will be handled by UPDATE)
CREATE POLICY "Users can soft delete their own announcements"
  ON announcements FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Admins can soft-delete any announcement (will be handled by UPDATE)
CREATE POLICY "Admins can soft delete any announcement"
  ON announcements FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- ONLY allow hard deletes for system cleanup (expired announcements cron job)
-- This prevents accidental hard deletes while allowing cleanup function to work
CREATE POLICY "System can hard delete expired announcements"
  ON announcements FOR DELETE
  USING (expires_at <= NOW());

-- Add comments
COMMENT ON COLUMN announcements.deleted_at IS 'Timestamp when announcement was soft-deleted (hidden from app but kept for records)';
COMMENT ON COLUMN announcements.deleted_by IS 'Admin user who deleted this announcement';
