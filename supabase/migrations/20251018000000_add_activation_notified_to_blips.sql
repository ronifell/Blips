-- Add activation_notified column to track whether nearby friends were notified when scheduled blip activated
-- This prevents duplicate notifications when scheduled blips go live

ALTER TABLE blips
ADD COLUMN IF NOT EXISTS activation_notified BOOLEAN DEFAULT FALSE;

-- Set activation_notified to true for all non-scheduled blips (immediate blips)
-- This ensures we only send activation notifications for scheduled blips
UPDATE blips
SET activation_notified = TRUE
WHERE is_scheduled = FALSE OR scheduled_at IS NULL;

-- Create index for efficient querying of newly activated scheduled blips
CREATE INDEX IF NOT EXISTS idx_blips_activation_check
ON blips(scheduled_at, activation_notified, is_scheduled)
WHERE is_scheduled = TRUE AND activation_notified = FALSE;

-- Comment for documentation
COMMENT ON COLUMN blips.activation_notified IS 'Tracks whether nearby friend notifications were sent when this scheduled blip activated. FALSE for scheduled blips that haven''t activated yet, TRUE after activation notification sent.';
