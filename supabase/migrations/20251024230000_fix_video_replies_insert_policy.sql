-- Fix video_replies INSERT policy to explicitly check replied_by field

-- Drop the existing INSERT policy
DROP POLICY IF EXISTS "Anyone can insert video replies" ON video_replies;

-- Create a new INSERT policy that validates replied_by matches auth.uid()
CREATE POLICY "Users can insert their own video replies"
  ON video_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (replied_by = auth.uid());
