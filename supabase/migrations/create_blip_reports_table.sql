-- Create blip_reports table for user reports
CREATE TABLE IF NOT EXISTS blip_reports (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  blip_id UUID NOT NULL REFERENCES blips(id) ON DELETE CASCADE,
  reported_by UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blip_owner_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  reviewed_by UUID REFERENCES users(id),
  reviewed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_blip_reports_blip_id ON blip_reports(blip_id);
CREATE INDEX IF NOT EXISTS idx_blip_reports_reported_by ON blip_reports(reported_by);
CREATE INDEX IF NOT EXISTS idx_blip_reports_status ON blip_reports(status);
CREATE INDEX IF NOT EXISTS idx_blip_reports_created_at ON blip_reports(created_at DESC);

-- Enable RLS
ALTER TABLE blip_reports ENABLE ROW LEVEL SECURITY;

-- Users can create reports
CREATE POLICY "Users can create reports"
  ON blip_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reported_by);

-- Users can view their own reports
CREATE POLICY "Users can view their own reports"
  ON blip_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = reported_by);

-- Admin can view all reports (assuming admin role exists)
-- You'll need to adjust this based on your admin authentication system
CREATE POLICY "Allow admins to view all reports"
  ON blip_reports
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Admin can update reports
CREATE POLICY "Allow admins to update reports"
  ON blip_reports
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );
