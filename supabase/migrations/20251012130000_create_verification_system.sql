-- Create verification applications table
CREATE TABLE IF NOT EXISTS verification_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  real_name TEXT NOT NULL,
  social_links JSONB DEFAULT '[]'::jsonb, -- Array of {platform: string, url: string, follower_count: number}
  id_front_url TEXT, -- URL to ID front image in storage
  id_back_url TEXT, -- URL to ID back image in storage
  certification_accepted BOOLEAN DEFAULT FALSE,
  terms_accepted BOOLEAN DEFAULT FALSE,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  rejection_reason TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  -- Only one active application per user at a time
  UNIQUE(user_id)
);

-- Create index for admin queries
CREATE INDEX IF NOT EXISTS idx_verification_applications_status ON verification_applications(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_verification_applications_user ON verification_applications(user_id);

-- Enable RLS
ALTER TABLE verification_applications ENABLE ROW LEVEL SECURITY;

-- Users can read their own applications
CREATE POLICY "Users can read their own verification applications"
  ON verification_applications FOR SELECT
  USING (auth.uid() = user_id);

-- Users can create their own applications
CREATE POLICY "Users can create verification applications"
  ON verification_applications FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Users can update their own pending applications
CREATE POLICY "Users can update their pending applications"
  ON verification_applications FOR UPDATE
  USING (auth.uid() = user_id AND status = 'pending')
  WITH CHECK (auth.uid() = user_id AND status = 'pending');

-- Admins can read all applications
CREATE POLICY "Admins can read all verification applications"
  ON verification_applications FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Admins can update applications (approve/reject)
CREATE POLICY "Admins can update verification applications"
  ON verification_applications FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Function to auto-update updated_at
CREATE OR REPLACE FUNCTION update_verification_applications_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update updated_at
CREATE TRIGGER update_verification_applications_updated_at_trigger
  BEFORE UPDATE ON verification_applications
  FOR EACH ROW
  EXECUTE FUNCTION update_verification_applications_updated_at();

-- Function to update user verification status when application is approved
CREATE OR REPLACE FUNCTION handle_verification_approval()
RETURNS TRIGGER AS $$
BEGIN
  -- If application status changed to approved, update user's is_verified field
  IF NEW.status = 'approved' AND OLD.status != 'approved' THEN
    UPDATE users
    SET is_verified = true
    WHERE id = NEW.user_id;
  END IF;

  -- If application status changed to rejected, ensure user is not verified
  IF NEW.status = 'rejected' AND OLD.status != 'rejected' THEN
    UPDATE users
    SET is_verified = false
    WHERE id = NEW.user_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to update user verification status
CREATE TRIGGER handle_verification_approval_trigger
  AFTER UPDATE ON verification_applications
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION handle_verification_approval();

-- Add comments
COMMENT ON TABLE verification_applications IS 'Verification applications for blue checkmark badges';
COMMENT ON COLUMN verification_applications.social_links IS 'Array of social media links with follower counts: [{platform, url, follower_count}]';
COMMENT ON COLUMN verification_applications.status IS 'Application status: pending, approved, or rejected';
