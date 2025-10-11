-- Add admin permissions for full access to blips table

-- Allow admins to delete any blip
CREATE POLICY "Allow admins to delete any blip"
  ON blips
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Allow admins to view all blips (bypass privacy restrictions)
CREATE POLICY "Allow admins to view all blips"
  ON blips
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Allow admins to update any blip
CREATE POLICY "Allow admins to update any blip"
  ON blips
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );
