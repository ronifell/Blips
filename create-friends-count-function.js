const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://obtsdsztblemlbvcrcdy.supabase.co';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceRoleKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  console.error('Please set it and try again.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function createFunction() {
  console.log('📝 Creating get_friends_count function...\n');

  const sql = `
-- Create a public function to get friends count for any user
-- This bypasses RLS policies to allow public viewing of friends counts on profiles

CREATE OR REPLACE FUNCTION get_friends_count(target_user_id uuid)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  friends_count integer;
BEGIN
  -- Count accepted friend requests where the target user is either sender or receiver
  SELECT COUNT(*)::integer
  INTO friends_count
  FROM friend_requests
  WHERE status = 'accepted'
    AND (sender_id = target_user_id OR receiver_id = target_user_id);

  RETURN COALESCE(friends_count, 0);
END;
$$;

-- Grant execute permission to authenticated users
GRANT EXECUTE ON FUNCTION get_friends_count(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION get_friends_count(uuid) TO anon;

-- Add comment explaining the function
COMMENT ON FUNCTION get_friends_count IS 'Returns the number of accepted friends for a given user, bypassing RLS to allow public profile viewing';
`;

  try {
    const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql });

    if (error) {
      // Try alternative method using direct query
      const { error: execError } = await supabase.from('_sql').select('*').limit(0);

      // Since exec_sql might not exist, let's write the SQL to a file for manual execution
      const outputPath = path.join(__dirname, 'temp_function.sql');
      fs.writeFileSync(outputPath, sql);

      console.log('⚠️  Could not execute via RPC.');
      console.log('📄 SQL has been written to:', outputPath);
      console.log('\nTo execute manually, run:');
      console.log(`psql "${supabaseUrl.replace('https://', 'postgresql://postgres:[YOUR-PASSWORD]@')}/postgres" -f temp_function.sql`);
      console.log('\nOr copy the SQL from temp_function.sql and execute it in the Supabase SQL Editor.');
      return;
    }

    console.log('✅ Function created successfully!');
    console.log('\nYou can now use it in your queries like:');
    console.log('  supabase.rpc("get_friends_count", { target_user_id: userId })');

  } catch (error) {
    console.error('❌ Error:', error.message);

    // Write SQL to file as fallback
    const outputPath = path.join(__dirname, 'temp_function.sql');
    fs.writeFileSync(outputPath, sql);

    console.log('\n📄 SQL has been written to:', outputPath);
    console.log('\nPlease execute it manually in the Supabase SQL Editor at:');
    console.log(`${supabaseUrl.replace('obtsdsztblemlbvcrcdy', 'app')}/project/obtsdsztblemlbvcrcdy/sql`);
  }
}

createFunction();
