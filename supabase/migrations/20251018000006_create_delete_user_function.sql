-- Create a function to properly delete a user (both auth and public records)
-- This handles the correct deletion order to avoid foreign key conflicts

-- Drop existing function if it exists
DROP FUNCTION IF EXISTS public.delete_user_completely(UUID);

-- Create the function
CREATE OR REPLACE FUNCTION public.delete_user_completely(user_id_to_delete UUID)
RETURNS BOOLEAN
SECURITY DEFINER  -- Run with elevated privileges
SET search_path = public, auth
LANGUAGE plpgsql
AS $$
BEGIN
  -- First, delete from public.users
  -- This will CASCADE to all related tables (blips, blocks, follows, etc.)
  DELETE FROM public.users WHERE id = user_id_to_delete;

  -- Then, delete from auth.users
  -- This must be done second because public.users might reference it
  DELETE FROM auth.users WHERE id = user_id_to_delete;

  RETURN TRUE;
EXCEPTION
  WHEN OTHERS THEN
    -- Log the error and return false
    RAISE WARNING 'Error deleting user %: %', user_id_to_delete, SQLERRM;
    RETURN FALSE;
END;
$$;

-- Grant execute permission to authenticated users and service role
GRANT EXECUTE ON FUNCTION public.delete_user_completely(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_user_completely(UUID) TO service_role;

-- Create a trigger to automatically delete public.users when auth.users is deleted
-- This ensures consistency between auth.users and public.users

-- Drop existing trigger if it exists
DROP TRIGGER IF EXISTS on_auth_user_deleted ON auth.users;
DROP FUNCTION IF EXISTS public.handle_user_deletion();

-- Create function to handle user deletion
CREATE OR REPLACE FUNCTION public.handle_user_deletion()
RETURNS TRIGGER
SECURITY DEFINER
SET search_path = public
LANGUAGE plpgsql
AS $$
BEGIN
  -- Delete the corresponding record from public.users
  -- This will CASCADE to all related tables
  DELETE FROM public.users WHERE id = OLD.id;

  RETURN OLD;
END;
$$;

-- Create trigger that fires when a user is deleted from auth.users
CREATE TRIGGER on_auth_user_deleted
  BEFORE DELETE ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_user_deletion();

-- Grant execute permission
GRANT EXECUTE ON FUNCTION public.handle_user_deletion() TO authenticated;
GRANT EXECUTE ON FUNCTION public.handle_user_deletion() TO service_role;

COMMENT ON FUNCTION public.delete_user_completely(UUID) IS 'Completely deletes a user from both auth.users and public.users tables along with all related data';
COMMENT ON FUNCTION public.handle_user_deletion() IS 'Automatically deletes public.users record when auth.users record is deleted';
