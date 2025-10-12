-- Add report_type column to profile_reports table
-- This distinguishes between regular reports and ban appeals

-- Add the column
ALTER TABLE profile_reports
ADD COLUMN IF NOT EXISTS report_type TEXT NOT NULL DEFAULT 'report'
CHECK (report_type IN ('report', 'appeal'));

-- Update existing rows to be 'report' type (already handled by default, but explicit)
UPDATE profile_reports SET report_type = 'report' WHERE report_type IS NULL;

-- Add index for better query performance
CREATE INDEX IF NOT EXISTS idx_profile_reports_report_type ON profile_reports(report_type);

-- Add comment for documentation
COMMENT ON COLUMN profile_reports.report_type IS 'Type of report: report for user reports, appeal for ban appeals';

-- Add RLS policy to allow users to view appeals where they are the reported user
CREATE POLICY "Users can view appeals about themselves"
  ON profile_reports
  FOR SELECT
  TO authenticated
  USING (
    report_type = 'appeal'
    AND auth.uid() = reported_user_id
  );
