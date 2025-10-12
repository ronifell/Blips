-- Ensure kidheat user is verified
-- This migration checks the verification application status and ensures the user is marked as verified

DO $$
DECLARE
  kidheat_user_id UUID;
  verification_status TEXT;
BEGIN
  -- Get kidheat's user ID
  SELECT id INTO kidheat_user_id FROM users WHERE username = 'kidheat';

  IF kidheat_user_id IS NOT NULL THEN
    -- Check if there's an approved verification application
    SELECT status INTO verification_status
    FROM verification_applications
    WHERE user_id = kidheat_user_id
    ORDER BY created_at DESC
    LIMIT 1;

    -- If verification is approved, ensure user is marked as verified
    IF verification_status = 'approved' THEN
      UPDATE users
      SET is_verified = true
      WHERE id = kidheat_user_id AND is_verified = false;

      RAISE NOTICE 'User kidheat verification status updated to true';
    ELSE
      RAISE NOTICE 'User kidheat verification application status: %', verification_status;
    END IF;
  ELSE
    RAISE NOTICE 'User kidheat not found';
  END IF;
END $$;

-- Also ensure the trigger exists and is working
-- Recreate the trigger to make sure it's active
DROP TRIGGER IF EXISTS handle_verification_approval_trigger ON verification_applications;

CREATE TRIGGER handle_verification_approval_trigger
  AFTER UPDATE ON verification_applications
  FOR EACH ROW
  WHEN (OLD.status IS DISTINCT FROM NEW.status)
  EXECUTE FUNCTION handle_verification_approval();
