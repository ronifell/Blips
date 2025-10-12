-- Add admin_response column to profile_reports table
-- This allows admins to respond directly to appeals

ALTER TABLE profile_reports ADD COLUMN IF NOT EXISTS admin_response TEXT;

-- Add comment for documentation
COMMENT ON COLUMN profile_reports.admin_response IS 'Admin response to the appeal, shown to the user';
