-- Add location tracking columns to users table
-- This allows us to notify friends when someone drops a blip nearby

ALTER TABLE public.users
ADD COLUMN IF NOT EXISTS last_known_lat DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS last_known_lon DOUBLE PRECISION,
ADD COLUMN IF NOT EXISTS last_location_update TIMESTAMP WITH TIME ZONE;

-- Add index for location queries
CREATE INDEX IF NOT EXISTS idx_users_last_location_update
ON public.users(last_location_update)
WHERE last_location_update IS NOT NULL;

-- Add comment explaining the columns
COMMENT ON COLUMN public.users.last_known_lat IS 'Last known latitude - updated when user views map or drops blip';
COMMENT ON COLUMN public.users.last_known_lon IS 'Last known longitude - updated when user views map or drops blip';
COMMENT ON COLUMN public.users.last_location_update IS 'Timestamp of last location update - used to determine recency';
