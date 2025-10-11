-- Add admin access to followers table for admin dashboard

-- Allow admins to view all follower relationships
CREATE POLICY "Allow admins to view all followers"
  ON followers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );
