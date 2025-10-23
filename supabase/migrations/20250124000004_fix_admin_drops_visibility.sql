-- Fix admin drops visibility - admins should be able to see all drops in admin panel
-- even if they've reached their view limit

-- Add a policy that allows admins to see ALL drops (including those that reached view limit)
CREATE POLICY "Admins can view all drops"
  ON admin_drops FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );
