-- Re-enable RLS with the correct approach
-- The issue is that foreign key checks on blips table trigger RLS

ALTER TABLE video_replies ENABLE ROW LEVEL SECURITY;

-- Drop all existing policies
DROP POLICY IF EXISTS "Authenticated users can insert video replies" ON video_replies;
DROP POLICY IF EXISTS "Users can insert their own video replies" ON video_replies;
DROP POLICY IF EXISTS "Anyone can insert video replies" ON video_replies;

-- Create INSERT policy that works with service role (bypasses RLS for foreign key checks)
CREATE POLICY "video_replies_insert_policy"
  ON video_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
