-- ============================================================================
-- ADD ADMIN ACCESS TO ANNOUNCEMENT REPORTS
-- ============================================================================
-- Allows admin users to view all announcement reports for moderation
-- ============================================================================

-- ============================================================================
-- RLS POLICY: Allow admins to view all announcement reports
-- ============================================================================

-- Admins can view all reports (for admin dashboard)
CREATE POLICY "Admins can view all announcement reports"
  ON announcement_reports FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- ============================================================================
-- COMMENTS (Documentation)
-- ============================================================================

COMMENT ON POLICY "Admins can view all announcement reports" ON announcement_reports IS
  'Allows users with is_admin=true to view all announcement reports for moderation purposes';
