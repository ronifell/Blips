-- Create blip_comments table
CREATE TABLE IF NOT EXISTS blip_comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  blip_id UUID NOT NULL REFERENCES blips(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES blip_comments(id) ON DELETE CASCADE,
  content TEXT NOT NULL,
  is_owner_engaged BOOLEAN DEFAULT FALSE, -- Tracks if blip owner has liked/replied to enable remote access
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create blip_comment_likes table
CREATE TABLE IF NOT EXISTS blip_comment_likes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES blip_comments(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(comment_id, user_id) -- Prevent duplicate likes
);

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_blip_comments_blip_id ON blip_comments(blip_id);
CREATE INDEX IF NOT EXISTS idx_blip_comments_user_id ON blip_comments(user_id);
CREATE INDEX IF NOT EXISTS idx_blip_comments_parent_id ON blip_comments(parent_comment_id);
CREATE INDEX IF NOT EXISTS idx_blip_comments_is_owner_engaged ON blip_comments(is_owner_engaged);
CREATE INDEX IF NOT EXISTS idx_blip_comment_likes_comment_id ON blip_comment_likes(comment_id);
CREATE INDEX IF NOT EXISTS idx_blip_comment_likes_user_id ON blip_comment_likes(user_id);

-- Enable RLS (Row Level Security)
ALTER TABLE blip_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE blip_comment_likes ENABLE ROW LEVEL SECURITY;

-- RLS Policies for blip_comments
-- Allow users to read comments on public blips they can access
CREATE POLICY "Users can read comments on accessible blips"
  ON blip_comments FOR SELECT
  USING (
    -- Can read if blip is public
    EXISTS (
      SELECT 1 FROM blips
      WHERE blips.id = blip_comments.blip_id
      AND blips.is_public = true
    )
    OR
    -- Can read own comments
    user_id = auth.uid()
    OR
    -- Blip owner can read all comments on their blips
    EXISTS (
      SELECT 1 FROM blips
      WHERE blips.id = blip_comments.blip_id
      AND blips.user_id = auth.uid()
    )
  );

-- Allow users to create comments
CREATE POLICY "Users can create comments"
  ON blip_comments FOR INSERT
  WITH CHECK (
    auth.uid() = user_id
  );

-- Allow users to update their own comments
CREATE POLICY "Users can update own comments"
  ON blip_comments FOR UPDATE
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- Allow users to delete their own comments
CREATE POLICY "Users can delete own comments"
  ON blip_comments FOR DELETE
  USING (auth.uid() = user_id);

-- RLS Policies for blip_comment_likes
-- Allow users to read likes
CREATE POLICY "Users can read comment likes"
  ON blip_comment_likes FOR SELECT
  USING (true);

-- Allow users to create likes
CREATE POLICY "Users can create likes"
  ON blip_comment_likes FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Allow users to delete their own likes
CREATE POLICY "Users can delete own likes"
  ON blip_comment_likes FOR DELETE
  USING (auth.uid() = user_id);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_blip_comments_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update updated_at
CREATE TRIGGER update_blip_comments_updated_at_trigger
  BEFORE UPDATE ON blip_comments
  FOR EACH ROW
  EXECUTE FUNCTION update_blip_comments_updated_at();

-- Function to set is_owner_engaged when owner likes or replies
CREATE OR REPLACE FUNCTION set_owner_engaged_on_interaction()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql;

-- Triggers to set owner engagement
CREATE TRIGGER set_owner_engaged_on_like
  AFTER INSERT ON blip_comment_likes
  FOR EACH ROW
  EXECUTE FUNCTION set_owner_engaged_on_interaction();

CREATE TRIGGER set_owner_engaged_on_reply
  AFTER INSERT ON blip_comments
  FOR EACH ROW
  EXECUTE FUNCTION set_owner_engaged_on_interaction();
