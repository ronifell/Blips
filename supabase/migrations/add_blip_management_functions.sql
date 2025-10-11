-- Function to update a blip (privacy or schedule)
CREATE OR REPLACE FUNCTION update_blip(
  p_blip_id UUID,
  p_user_id UUID,
  p_is_public BOOLEAN DEFAULT NULL,
  p_friends_only BOOLEAN DEFAULT NULL,
  p_scheduled_at TIMESTAMP WITH TIME ZONE DEFAULT NULL
)
RETURNS JSON AS $$
DECLARE
  v_result JSON;
BEGIN
  -- Check if user owns the blip
  IF NOT EXISTS (
    SELECT 1 FROM blips WHERE id = p_blip_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You do not own this blip';
  END IF;

  -- Update the blip
  UPDATE blips
  SET
    is_public = COALESCE(p_is_public, is_public),
    friends_only = COALESCE(p_friends_only, friends_only),
    scheduled_at = COALESCE(p_scheduled_at, scheduled_at),
    updated_at = NOW()
  WHERE id = p_blip_id;

  -- Return updated blip
  SELECT json_build_object(
    'id', id,
    'is_public', is_public,
    'friends_only', friends_only,
    'scheduled_at', scheduled_at,
    'updated_at', updated_at
  ) INTO v_result
  FROM blips
  WHERE id = p_blip_id;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to delete a blip
CREATE OR REPLACE FUNCTION delete_blip(
  p_blip_id UUID,
  p_user_id UUID
)
RETURNS JSON AS $$
BEGIN
  -- Check if user owns the blip
  IF NOT EXISTS (
    SELECT 1 FROM blips WHERE id = p_blip_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You do not own this blip';
  END IF;

  -- Delete the blip (cascade will handle likes, views, etc.)
  DELETE FROM blips WHERE id = p_blip_id;

  RETURN json_build_object('success', true, 'deleted_id', p_blip_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Function to get user's scheduled blips
CREATE OR REPLACE FUNCTION get_scheduled_blips(p_user_id UUID)
RETURNS TABLE (
  id UUID,
  video_url TEXT,
  thumbnail_url TEXT,
  scheduled_at TIMESTAMP WITH TIME ZONE,
  is_public BOOLEAN,
  friends_only BOOLEAN,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    b.id,
    b.video_url,
    b.thumbnail_url,
    b.scheduled_at,
    b.is_public,
    b.friends_only,
    b.latitude,
    b.longitude,
    b.created_at
  FROM blips b
  WHERE b.user_id = p_user_id
    AND b.scheduled_at > NOW()
  ORDER BY b.scheduled_at ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
