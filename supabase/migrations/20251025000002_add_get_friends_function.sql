-- Function to get list of friends (mutual follows)
CREATE OR REPLACE FUNCTION get_friends(user_id UUID)
RETURNS TABLE (
  id UUID,
  username TEXT,
  display_name TEXT,
  avatar_url TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  RETURN QUERY
  SELECT DISTINCT
    u.id,
    u.username,
    u.display_name,
    u.avatar_url
  FROM public.users u
  WHERE u.id IN (
    -- Find mutual follows (friends)
    SELECT f1.following_id
    FROM public.followers f1
    INNER JOIN public.followers f2
      ON f1.follower_id = f2.following_id
      AND f1.following_id = f2.follower_id
    WHERE f1.follower_id = user_id
  )
  ORDER BY u.username;
END;
$$;

COMMENT ON FUNCTION get_friends IS 'Returns list of friends (mutual follows) for a given user';
