-- Allow authenticated users to increment the view count on admin drops
-- This is needed when users view admin drops to track how many times they've been seen

-- Create a PostgreSQL function to increment view count
-- Using SECURITY DEFINER allows this function to bypass RLS policies
CREATE OR REPLACE FUNCTION increment_admin_drop_view_count(drop_id_param UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER -- This allows the function to bypass RLS
AS $$
DECLARE
  new_count INTEGER;
BEGIN
  -- Increment the views_count and return the new count
  UPDATE admin_drops
  SET views_count = COALESCE(views_count, 0) + 1,
      updated_at = NOW()
  WHERE id = drop_id_param
  RETURNING views_count INTO new_count;

  RETURN new_count;
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION increment_admin_drop_view_count(UUID) TO authenticated;
