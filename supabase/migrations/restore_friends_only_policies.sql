-- Restore proper RLS policies for friends-only visibility

-- Drop the overly permissive policy
DROP POLICY IF EXISTS "Allow all SELECT" ON blips;

-- Recreate proper visibility policies
CREATE POLICY "Users can view public blips" ON blips
  FOR SELECT
  USING (
    visibility = 'public'
    AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    AND (delete_at IS NULL OR delete_at > NOW())
  );

CREATE POLICY "Users can view their own blips" ON blips
  FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Users can view friends only blips from friends" ON blips
  FOR SELECT
  USING (
    visibility = 'friends_only'
    AND (scheduled_at IS NULL OR scheduled_at <= NOW())
    AND (delete_at IS NULL OR delete_at > NOW())
    AND (
      -- Check if requesting user is friends with the blip owner
      EXISTS (
        SELECT 1 FROM friend_requests
        WHERE status = 'accepted'
        AND (
          (sender_id = auth.uid() AND receiver_id = blips.user_id)
          OR
          (receiver_id = auth.uid() AND sender_id = blips.user_id)
        )
      )
    )
  );
