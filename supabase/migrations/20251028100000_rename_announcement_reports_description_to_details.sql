-- ============================================================================
-- RENAME ANNOUNCEMENT_REPORTS DESCRIPTION TO DETAILS
-- ============================================================================
-- Makes announcement_reports consistent with other report tables
-- ============================================================================

-- Rename description column to details to match blip_reports and profile_reports
ALTER TABLE announcement_reports
RENAME COLUMN description TO details;

-- Add comment
COMMENT ON COLUMN announcement_reports.details IS 'Additional details provided by the reporter (renamed from description for consistency)';
