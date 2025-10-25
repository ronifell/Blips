-- Create table to track admin drop views
CREATE TABLE IF NOT EXISTS admin_drop_views (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_drop_id UUID NOT NULL REFERENCES admin_drops(id) ON DELETE CASCADE,
  viewer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewed_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),

  -- Ensure each user can only view each admin drop once
  UNIQUE(admin_drop_id, viewer_id)
);

-- Index for faster lookups
CREATE INDEX idx_admin_drop_views_drop_id ON admin_drop_views(admin_drop_id);
CREATE INDEX idx_admin_drop_views_viewer_id ON admin_drop_views(viewer_id);

-- Enable RLS
ALTER TABLE admin_drop_views ENABLE ROW LEVEL SECURITY;

-- Policy: Users can insert their own view records
CREATE POLICY "Users can track their own admin drop views"
ON admin_drop_views
FOR INSERT
TO authenticated
WITH CHECK (viewer_id = auth.uid());

-- Policy: Users can read all view records (needed for counting)
CREATE POLICY "Anyone can read admin drop views"
ON admin_drop_views
FOR SELECT
TO authenticated
USING (true);

-- Policy: Admins can read all view records for analytics
CREATE POLICY "Admins can read all admin drop views"
ON admin_drop_views
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM users
    WHERE users.id = auth.uid()
    AND users.is_admin = true
  )
);
