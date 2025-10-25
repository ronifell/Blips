-- Complete RLS policy reset for video_replies table
-- Drop all existing policies

DROP POLICY IF EXISTS "Users can view replies to their own blips" ON video_replies;
DROP POLICY IF EXISTS "Authenticated users can create video replies" ON video_replies;
DROP POLICY IF EXISTS "Users can view their own replies" ON video_replies;
DROP POLICY IF EXISTS "Users can update their own video replies" ON video_replies;
DROP POLICY IF EXISTS "Blip owners can delete video replies" ON video_replies;
DROP POLICY IF EXISTS "Reply creators can delete their own replies" ON video_replies;

-- Create comprehensive SELECT policy (users can see replies to their blips OR replies they created)
CREATE POLICY "video_replies_select_policy"
  ON video_replies
  FOR SELECT
  USING (
    auth.uid() IS NOT NULL
    AND (
      replied_by = auth.uid()
      OR blip_id IN (SELECT id FROM blips WHERE user_id = auth.uid())
    )
  );

-- Create simple INSERT policy (any authenticated user can insert if replied_by matches their ID)
CREATE POLICY "video_replies_insert_policy"
  ON video_replies
  FOR INSERT
  WITH CHECK (auth.uid() IS NOT NULL AND replied_by = auth.uid());

-- Create UPDATE policy (users can update their own replies)
CREATE POLICY "video_replies_update_policy"
  ON video_replies
  FOR UPDATE
  USING (auth.uid() IS NOT NULL AND replied_by = auth.uid());

-- Create DELETE policy (users can delete their own replies OR blip owners can delete replies to their blips)
CREATE POLICY "video_replies_delete_policy"
  ON video_replies
  FOR DELETE
  USING (
    auth.uid() IS NOT NULL
    AND (
      replied_by = auth.uid()
      OR blip_id IN (SELECT id FROM blips WHERE user_id = auth.uid())
    )
  );
