-- Backfill owner_engaged flags for existing comments
-- This marks comments as owner-engaged if the blip owner has replied to them

UPDATE blip_comments AS parent_comment
SET is_owner_engaged = true
WHERE parent_comment.parent_comment_id IS NULL  -- Only top-level comments
AND EXISTS (
  -- Check if there's a reply from the blip owner
  SELECT 1
  FROM blip_comments AS reply
  INNER JOIN blips ON blips.id = parent_comment.blip_id
  WHERE reply.parent_comment_id = parent_comment.id
    AND reply.user_id = blips.user_id  -- Reply is from blip owner
)
AND parent_comment.is_owner_engaged = false;  -- Only update if not already marked
