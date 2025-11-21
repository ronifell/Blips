-- This script fixes the owner-engaged trigger to:
-- 1. Properly handle likes on reply comments (finds top-level parent)
-- 2. Bypass RLS policies using SECURITY DEFINER
-- 3. Backfill existing comments where owner has engaged

-- Drop existing triggers and function
DROP TRIGGER IF EXISTS set_owner_engaged_on_like ON blip_comment_likes;
DROP TRIGGER IF EXISTS set_owner_engaged_on_reply ON blip_comments;
DROP FUNCTION IF EXISTS set_owner_engaged_on_interaction();

-- Create improved function with SECURITY DEFINER to bypass RLS
CREATE OR REPLACE FUNCTION set_owner_engaged_on_interaction()
RETURNS TRIGGER
SECURITY DEFINER -- This allows the function to bypass RLS policies
SET search_path = public
LANGUAGE plpgsql
AS $$
DECLARE
  blip_owner_id UUID;
  target_comment_id UUID;
  top_level_comment_id UUID;
BEGIN
  -- Get the blip owner
  IF TG_TABLE_NAME = 'blip_comment_likes' THEN
    -- Owner liked a comment - need to find the blip owner and top-level comment
    SELECT b.user_id, c.id, c.parent_comment_id
    INTO blip_owner_id, target_comment_id, top_level_comment_id
    FROM blip_comments c
    JOIN blips b ON b.id = c.blip_id
    WHERE c.id = NEW.comment_id;

    -- If liker is the blip owner, mark the top-level comment as owner-engaged
    IF NEW.user_id = blip_owner_id THEN
      -- If this is already a top-level comment, mark it directly
      IF top_level_comment_id IS NULL THEN
        UPDATE blip_comments
        SET is_owner_engaged = true
        WHERE id = target_comment_id;
      ELSE
        -- This is a reply, find the top-level parent
        WITH RECURSIVE comment_tree AS (
          SELECT id, parent_comment_id
          FROM blip_comments
          WHERE id = target_comment_id

          UNION ALL

          SELECT c.id, c.parent_comment_id
          FROM blip_comments c
          JOIN comment_tree ct ON c.id = ct.parent_comment_id
        )
        UPDATE blip_comments
        SET is_owner_engaged = true
        WHERE id = (
          SELECT id FROM comment_tree
          WHERE parent_comment_id IS NULL
          LIMIT 1
        );
      END IF;
    END IF;

  ELSIF TG_TABLE_NAME = 'blip_comments' AND NEW.parent_comment_id IS NOT NULL THEN
    -- Owner replied to a comment
    SELECT b.user_id, c.id INTO blip_owner_id, target_comment_id
    FROM blip_comments c
    JOIN blips b ON b.id = c.blip_id
    WHERE c.id = NEW.parent_comment_id;

    -- If replier is the blip owner, mark parent comment as owner-engaged
    IF NEW.user_id = blip_owner_id THEN
      -- Find the top-level comment
      WITH RECURSIVE comment_tree AS (
        SELECT id, parent_comment_id
        FROM blip_comments
        WHERE id = NEW.parent_comment_id

        UNION ALL

        SELECT c.id, c.parent_comment_id
        FROM blip_comments c
        JOIN comment_tree ct ON c.id = ct.parent_comment_id
      )
      UPDATE blip_comments
      SET is_owner_engaged = true
      WHERE id = (
        SELECT id FROM comment_tree
        WHERE parent_comment_id IS NULL
        LIMIT 1
      );
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- Recreate triggers
CREATE TRIGGER set_owner_engaged_on_like
  AFTER INSERT ON blip_comment_likes
  FOR EACH ROW
  EXECUTE FUNCTION set_owner_engaged_on_interaction();

CREATE TRIGGER set_owner_engaged_on_reply
  AFTER INSERT ON blip_comments
  FOR EACH ROW
  EXECUTE FUNCTION set_owner_engaged_on_interaction();

-- Backfill existing comments where owner has engaged
UPDATE blip_comments AS parent_comment
SET is_owner_engaged = true
WHERE parent_comment.parent_comment_id IS NULL  -- Only top-level comments
AND parent_comment.is_owner_engaged = false
AND (
  -- Check if there's a reply from the blip owner
  EXISTS (
    SELECT 1
    FROM blip_comments AS reply
    INNER JOIN blips ON blips.id = parent_comment.blip_id
    WHERE reply.parent_comment_id = parent_comment.id
      AND reply.user_id = blips.user_id  -- Reply is from blip owner
  )
  OR
  -- Check if there's a like from the blip owner
  EXISTS (
    SELECT 1
    FROM blip_comment_likes AS likes
    INNER JOIN blips ON blips.id = parent_comment.blip_id
    WHERE likes.comment_id = parent_comment.id
      AND likes.user_id = blips.user_id  -- Like is from blip owner
  )
);
