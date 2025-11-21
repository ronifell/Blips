const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.gxBB4iHN0xWjKP4vQmE9fkZ6iD7uRYxRgqkRh0m6haI';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function runMigration() {
  console.log('🚀 Adding avatar_url column to users table...\n');

  try {
    // First, check if the column already exists
    console.log('1. Checking if avatar_url column exists...');
    const { data: tableInfo, error: checkError } = await supabase
      .from('users')
      .select('avatar_url')
      .limit(1);

    if (!checkError) {
      console.log('✅ avatar_url column already exists!');
      return;
    }

    console.log('Column does not exist yet. Adding it...\n');

    // Use raw SQL via RPC
    console.log('2. Creating helper function to run SQL...');

    // First create a simple exec function if it doesn't exist
    await supabase.rpc('query', {
      sql: `
        CREATE OR REPLACE FUNCTION exec_sql(sql text)
        RETURNS void AS $$
        BEGIN
          EXECUTE sql;
        END;
        $$ LANGUAGE plpgsql SECURITY DEFINER;
      `
    });

    console.log('3. Adding avatar_url column...');
    const { error: addColumnError } = await supabase.rpc('exec_sql', {
      sql: 'ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;'
    });

    if (addColumnError) {
      console.error('❌ Error:', addColumnError);
      console.log('\n⚠️  You may need to run this migration manually in the Supabase dashboard.');
      console.log('SQL to run:\n');
      console.log('ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;');
      process.exit(1);
    }

    console.log('✅ avatar_url column added successfully!');

    // Verify
    const { data: verifyData, error: verifyError } = await supabase
      .from('users')
      .select('avatar_url')
      .limit(1);

    if (!verifyError) {
      console.log('✅ Verification passed - column is accessible!');
    }

    console.log('\n✨ Migration complete!');
  } catch (error) {
    console.error('❌ Unexpected error:', error.message);
    console.log('\n⚠️  Please run this SQL manually in the Supabase SQL Editor:');
    console.log('\nALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;\n');
    process.exit(1);
  }
}

runMigration();
