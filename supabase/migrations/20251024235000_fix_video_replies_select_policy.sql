-- Fix video_replies SELECT policy to allow users to see their own replies
-- The complex subquery was causing RLS issues when trying to SELECT the inserted row

-- Drop the restrictive SELECT policy
DROP POLICY IF EXISTS "View own replies or replies to own blips" ON video_replies;

-- Create a simpler SELECT policy that allows users to see their own replies
CREATE POLICY "Users can view their own replies"
  ON video_replies
  FOR SELECT
  TO authenticated
  USING (replied_by = auth.uid());

-- Also allow users to see replies to their own blips (for notifications)
CREATE POLICY "Users can view replies to their blips"
  ON video_replies
  FOR SELECT
  TO authenticated
  USING (blip_id IN (SELECT id FROM blips WHERE user_id = auth.uid()));
