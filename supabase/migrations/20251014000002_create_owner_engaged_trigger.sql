-- Function to mark top-level comments as owner-engaged
CREATE OR REPLACE FUNCTION mark_comment_owner_engaged()
RETURNS TRIGGER AS $$
DECLARE
  blip_owner_id UUID;
  top_level_comment_id UUID;
BEGIN
  -- Get the blip owner
  SELECT user_id INTO blip_owner_id
  FROM blips
  WHERE id = NEW.blip_id;

  -- Check if the new comment/like is from the blip owner
  IF NEW.user_id = blip_owner_id THEN
    -- Determine the top-level comment ID
    IF NEW.parent_comment_id IS NULL THEN
      -- This is a top-level comment being liked/replied to
      top_level_comment_id := NEW.id;
    ELSE
      -- This is a reply, find the top-level parent
      top_level_comment_id := NEW.parent_comment_id;
    END IF;

    -- Mark the top-level comment as owner-engaged
    UPDATE blip_comments
    SET is_owner_engaged = true
    WHERE id = top_level_comment_id
      AND is_owner_engaged = false;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger when owner replies to a comment
CREATE TRIGGER mark_owner_engaged_on_reply
  AFTER INSERT ON blip_comments
  FOR EACH ROW
  WHEN (NEW.parent_comment_id IS NOT NULL)
  EXECUTE FUNCTION mark_comment_owner_engaged();

-- Function to mark comment as owner-engaged when owner likes it
CREATE OR REPLACE FUNCTION mark_comment_owner_engaged_on_like()
RETURNS TRIGGER AS $$
DECLARE
  blip_owner_id UUID;
  comment_blip_id UUID;
  top_level_comment_id UUID;
  parent_id UUID;
BEGIN
  -- Get the comment's blip_id and parent_comment_id
  SELECT blip_id, parent_comment_id INTO comment_blip_id, parent_id
  FROM blip_comments
  WHERE id = NEW.comment_id;

  -- Get the blip owner
  SELECT user_id INTO blip_owner_id
  FROM blips
  WHERE id = comment_blip_id;

  -- Check if the like is from the blip owner
  IF NEW.user_id = blip_owner_id THEN
    -- Determine the top-level comment ID
    IF parent_id IS NULL THEN
      -- This is a top-level comment
      top_level_comment_id := NEW.comment_id;
    ELSE
      -- This is a reply, use the parent as top-level
      top_level_comment_id := parent_id;
    END IF;

    -- Mark the top-level comment as owner-engaged
    UPDATE blip_comments
    SET is_owner_engaged = true
    WHERE id = top_level_comment_id
      AND is_owner_engaged = false;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger when owner likes a comment
CREATE TRIGGER mark_owner_engaged_on_like
  AFTER INSERT ON blip_comment_likes
  FOR EACH ROW
  EXECUTE FUNCTION mark_comment_owner_engaged_on_like();
