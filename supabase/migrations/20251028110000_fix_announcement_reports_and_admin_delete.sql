-- ============================================================================
-- FIX ANNOUNCEMENT REPORTS AND ADMIN DELETE PERMISSIONS
-- ============================================================================
-- Adds missing reviewed_at and reviewed_by columns to announcement_reports
-- Adds admin delete permission for announcements
-- ============================================================================

-- Add reviewed_at and reviewed_by columns to announcement_reports
ALTER TABLE announcement_reports
ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITH TIME ZONE;

-- Create index for performance
CREATE INDEX IF NOT EXISTS idx_announcement_reports_reviewed_by ON announcement_reports(reviewed_by);

-- Add admin delete policy for announcements
CREATE POLICY "Admins can delete any announcement"
  ON announcements FOR DELETE
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Add admin update policy for announcement_reports (for status changes)
CREATE POLICY "Admins can update announcement reports"
  ON announcement_reports FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Add comments
COMMENT ON COLUMN announcement_reports.reviewed_by IS 'Admin user who reviewed this report';
COMMENT ON COLUMN announcement_reports.reviewed_at IS 'Timestamp when report was reviewed';
