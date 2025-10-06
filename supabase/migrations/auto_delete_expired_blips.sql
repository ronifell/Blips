-- Create a function to automatically delete expired blips
CREATE OR REPLACE FUNCTION auto_delete_expired_blips()
RETURNS trigger AS $$
BEGIN
  -- Delete blips that have reached their delete_at time
  DELETE FROM blips
  WHERE delete_at IS NOT NULL
    AND delete_at <= NOW();

  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

-- Create a trigger that runs every time we check for expired blips
-- We'll trigger this on INSERT to blips table to periodically check
DROP TRIGGER IF EXISTS trigger_delete_expired_blips ON blips;
CREATE TRIGGER trigger_delete_expired_blips
  AFTER INSERT OR UPDATE ON blips
  FOR EACH STATEMENT
  EXECUTE FUNCTION auto_delete_expired_blips();

-- Also create a scheduled job using pg_cron if available
-- Run every minute to delete expired blips
-- Note: pg_cron must be enabled in Supabase
DO $$
BEGIN
  -- Try to create cron job, ignore if pg_cron is not available
  BEGIN
    PERFORM cron.schedule(
      'delete-expired-blips',
      '* * * * *', -- Every minute
      $$DELETE FROM blips WHERE delete_at IS NOT NULL AND delete_at <= NOW()$$
    );
  EXCEPTION WHEN OTHERS THEN
    NULL; -- Ignore if pg_cron extension is not available
  END;
END $$;
