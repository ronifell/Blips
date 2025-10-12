-- Enable realtime for users table
-- This allows the mobile app to receive instant updates when a user is banned/unbanned

-- Enable realtime replication for the users table (idempotent)
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE users;
  EXCEPTION
    WHEN duplicate_object THEN
      -- Table already in publication, skip
      NULL;
  END;
END $$;

-- Add comment
COMMENT ON TABLE users IS 'Users table with realtime enabled for ban status changes';
