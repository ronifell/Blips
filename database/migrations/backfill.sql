-- Update existing comments to mark them as owner-engaged if the blip owner has replied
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

-- Show results
SELECT
  c.id,
  c.content,
  c.is_owner_engaged,
  u.username as commenter,
  bo.username as blip_owner
FROM blip_comments c
JOIN users u ON c.user_id = u.id
JOIN blips b ON c.blip_id = b.id
JOIN users bo ON b.user_id = bo.id
WHERE c.parent_comment_id IS NULL
  AND c.is_owner_engaged = true
ORDER BY c.created_at DESC
LIMIT 10;
