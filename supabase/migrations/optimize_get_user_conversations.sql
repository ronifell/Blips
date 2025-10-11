-- Optimized RPC function to get user conversations with all details in a single query
-- This eliminates the N+1 query problem by using JOINs instead of sequential queries

CREATE OR REPLACE FUNCTION get_user_conversations_optimized(p_user_id UUID)
RETURNS TABLE (
  conversation_id UUID,
  conversation_created_at TIMESTAMP WITH TIME ZONE,
  conversation_updated_at TIMESTAMP WITH TIME ZONE,
  other_user_id UUID,
  other_user_username TEXT,
  other_user_avatar_url TEXT,
  last_message_id UUID,
  last_message_content TEXT,
  last_message_created_at TIMESTAMP WITH TIME ZONE,
  last_message_sender_id UUID,
  last_message_is_read BOOLEAN,
  last_message_read_at TIMESTAMP WITH TIME ZONE,
  unread_count BIGINT
) AS $$
BEGIN
  RETURN QUERY
  WITH user_conversations AS (
    -- Get all conversations for the user
    SELECT cp.conversation_id
    FROM conversation_participants cp
    WHERE cp.user_id = p_user_id
  ),
  other_participants AS (
    -- Get other participants in each conversation
    SELECT
      cp.conversation_id,
      cp.user_id,
      u.username,
      u.avatar_url
    FROM conversation_participants cp
    INNER JOIN users u ON u.id = cp.user_id
    WHERE cp.conversation_id IN (SELECT uc.conversation_id FROM user_conversations uc)
      AND cp.user_id != p_user_id
  ),
  latest_messages AS (
    -- Get the latest message for each conversation
    SELECT DISTINCT ON (m.conversation_id)
      m.conversation_id,
      m.id,
      m.content,
      m.created_at,
      m.sender_id,
      m.is_read,
      m.read_at
    FROM messages m
    WHERE m.conversation_id IN (SELECT uc.conversation_id FROM user_conversations uc)
    ORDER BY m.conversation_id, m.created_at DESC
  ),
  unread_counts AS (
    -- Count unread messages for each conversation
    SELECT
      m.conversation_id,
      COUNT(*) as count
    FROM messages m
    WHERE m.conversation_id IN (SELECT uc.conversation_id FROM user_conversations uc)
      AND m.is_read = FALSE
      AND m.sender_id != p_user_id
    GROUP BY m.conversation_id
  )
  SELECT
    c.id,
    c.created_at,
    c.updated_at,
    op.user_id,
    op.username,
    op.avatar_url,
    lm.id,
    lm.content,
    lm.created_at,
    lm.sender_id,
    lm.is_read,
    lm.read_at,
    COALESCE(uc.count, 0)
  FROM conversations c
  INNER JOIN user_conversations uc_list ON uc_list.conversation_id = c.id
  LEFT JOIN other_participants op ON op.conversation_id = c.id
  LEFT JOIN latest_messages lm ON lm.conversation_id = c.id
  LEFT JOIN unread_counts uc ON uc.conversation_id = c.id
  ORDER BY c.updated_at DESC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_user_conversations_optimized(UUID) TO authenticated;
