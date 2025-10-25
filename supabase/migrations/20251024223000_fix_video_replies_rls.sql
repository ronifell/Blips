-- Fix video replies RLS policy to be more permissive
-- This ensures users can create video replies without issues

-- Drop the old restrictive policy
DROP POLICY IF EXISTS "Authenticated users can create video replies" ON video_replies;

-- Create a new, more permissive policy for inserts
CREATE POLICY "Authenticated users can create video replies"
  ON video_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (
    replied_by = auth.uid()
  );

-- Also add a policy to allow users to view replies they've created
DROP POLICY IF EXISTS "Users can view their own replies" ON video_replies;

CREATE POLICY "Users can view their own replies"
  ON video_replies
  FOR SELECT
  TO authenticated
  USING (
    replied_by = auth.uid()
    OR blip_id IN (
      SELECT id FROM blips WHERE user_id = auth.uid()
    )
  );
