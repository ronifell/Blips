const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.LBRxEAWTJVFDGDgAZ1jAG9-6lf1BmBQs0__1ynStN3M';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

const sql = `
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
`;

async function applyMigration() {
  try {
    console.log('Applying email sync trigger migration...');

    const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql });

    if (error) {
      console.error('Error applying migration:', error);
      process.exit(1);
    }

    console.log('✅ Migration applied successfully!');
    console.log('Email will now automatically sync from auth.users to public.users when verified.');
  } catch (err) {
    console.error('Unexpected error:', err);
    process.exit(1);
  }
}

applyMigration();
