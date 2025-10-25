-- Create function to sync email from auth.users to public.users when email is verified
CREATE OR REPLACE FUNCTION sync_user_email_on_verification()
RETURNS TRIGGER AS $$
BEGIN
  -- Only update if email actually changed and is now confirmed
  IF NEW.email != OLD.email AND NEW.email_confirmed_at IS NOT NULL THEN
    UPDATE public.users
    SET email = NEW.email
    WHERE id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create trigger on auth.users to sync email when it's verified
DROP TRIGGER IF EXISTS on_auth_user_email_verified ON auth.users;
CREATE TRIGGER on_auth_user_email_verified
  AFTER UPDATE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION sync_user_email_on_verification();
