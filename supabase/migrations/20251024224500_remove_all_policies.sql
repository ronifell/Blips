-- Remove ALL policies from video_replies table

DROP POLICY IF EXISTS "video_replies_select_policy" ON video_replies;
DROP POLICY IF EXISTS "video_replies_insert_policy" ON video_replies;
DROP POLICY IF EXISTS "video_replies_update_policy" ON video_replies;
DROP POLICY IF EXISTS "video_replies_delete_policy" ON video_replies;
