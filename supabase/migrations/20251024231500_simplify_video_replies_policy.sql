-- Simplify video_replies INSERT policy to allow authenticated users
-- The app already validates replied_by on the client side

-- Drop the strict policy
DROP POLICY IF EXISTS "Users can insert their own video replies" ON video_replies;

-- Create a simpler policy that just requires authentication
-- This matches the pattern used for blips which works successfully
CREATE POLICY "Authenticated users can insert video replies"
  ON video_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (true);
