-- Re-enable RLS and create proper policies for video_replies

-- Enable RLS
ALTER TABLE video_replies ENABLE ROW LEVEL SECURITY;

-- Allow all authenticated users to insert video replies
CREATE POLICY "Anyone can insert video replies"
  ON video_replies
  FOR INSERT
  TO authenticated
  WITH CHECK (true);

-- Allow users to select replies they created or replies to their blips
CREATE POLICY "View own replies or replies to own blips"
  ON video_replies
  FOR SELECT
  TO authenticated
  USING (
    replied_by = auth.uid()
    OR blip_id IN (SELECT id FROM blips WHERE user_id = auth.uid())
  );

-- Allow users to update their own replies
CREATE POLICY "Update own replies"
  ON video_replies
  FOR UPDATE
  TO authenticated
  USING (replied_by = auth.uid());

-- Allow users to delete their own replies or blip owners to delete replies to their blips
CREATE POLICY "Delete own replies or replies to own blips"
  ON video_replies
  FOR DELETE
  TO authenticated
  USING (
    replied_by = auth.uid()
    OR blip_id IN (SELECT id FROM blips WHERE user_id = auth.uid())
  );
