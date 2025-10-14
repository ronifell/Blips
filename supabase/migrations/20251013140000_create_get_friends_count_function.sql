-- Create a public function to get friends count for any user
-- This bypasses RLS policies to allow public viewing of friends counts on profiles

CREATE OR REPLACE FUNCTION get_friends_count(target_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  friends_count integer;
BEGIN
  -- Count accepted friend requests where the target user is either sender or receiver
  SELECT COUNT(*)::integer
  INTO friends_count
  FROM friend_requests
  WHERE status = 'accepted'
    AND (sender_id = target_user_id OR receiver_id = target_user_id);

  RETURN COALESCE(friends_count, 0);
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_friends_count(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION get_friends_count(uuid) TO anon;

-- Add comment explaining the function
COMMENT ON FUNCTION get_friends_count IS 'Returns the number of accepted friends for a given user, bypassing RLS to allow public profile viewing';
