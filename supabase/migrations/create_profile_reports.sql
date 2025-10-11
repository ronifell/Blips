-- Create profile reports table
CREATE TABLE IF NOT EXISTS profile_reports (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  reported_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK (reason IN ('Fake account', 'Impersonating', 'Inappropriate posts', 'Other')),
  details TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed')),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Add indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_profile_reports_reported_user_id ON profile_reports(reported_user_id);
CREATE INDEX IF NOT EXISTS idx_profile_reports_reported_by ON profile_reports(reported_by);
CREATE INDEX IF NOT EXISTS idx_profile_reports_status ON profile_reports(status);
CREATE INDEX IF NOT EXISTS idx_profile_reports_created_at ON profile_reports(created_at DESC);

-- Enable RLS
ALTER TABLE profile_reports ENABLE ROW LEVEL SECURITY;

-- Allow users to report profiles
CREATE POLICY "Users can report profiles"
  ON profile_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reported_by);

-- Allow users to view their own reports
CREATE POLICY "Users can view their own reports"
  ON profile_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = reported_by);

-- Allow admins to view all profile reports
CREATE POLICY "Admins can view all profile reports"
  ON profile_reports
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Allow admins to update profile reports (mark as reviewed)
CREATE POLICY "Admins can update profile reports"
  ON profile_reports
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Allow admins to delete profile reports
CREATE POLICY "Admins can delete profile reports"
  ON profile_reports
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );
