-- Allow users to SELECT blips for foreign key validation when creating video replies
-- This is needed so PostgreSQL can validate the blip_id foreign key

CREATE POLICY "Allow SELECT for foreign key validation"
  ON blips
  FOR SELECT
  TO authenticated
  USING (true);
