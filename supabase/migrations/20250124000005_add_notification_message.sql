-- Add notification fields to admin_drops table
-- This allows admins to specify a custom notification message and radius when creating drops
-- The message will be sent to users within the specified radius of the drop location

-- Add notification message field
ALTER TABLE admin_drops
ADD COLUMN notification_message TEXT;

-- Add notification radius in miles (0.1 to 100 miles in 0.1 increments)
ALTER TABLE admin_drops
ADD COLUMN notification_radius_miles DECIMAL(5,1) DEFAULT 5.0;

-- Add comments to document the fields
COMMENT ON COLUMN admin_drops.notification_message IS 'Custom notification message sent to users within notification radius when drop is created';
COMMENT ON COLUMN admin_drops.notification_radius_miles IS 'Radius in miles for sending notifications (0.1 to 100 miles)';
COMMENT ON COLUMN admin_drops.radius IS 'Drop activation radius in feet (not meters)';
