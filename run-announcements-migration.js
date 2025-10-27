const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function runMigration() {
  console.log('Running announcements migration...\n');

  try {
    // Read the migration file
    const migrationPath = path.join(__dirname, 'supabase', 'migrations', '20251026000000_create_announcements_system.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    console.log('Migration file loaded. Executing SQL...\n');

    // Execute the SQL using RPC
    const { data, error } = await supabase.rpc('exec_sql', { sql_string: sql });

    if (error) {
      console.error('❌ Migration failed:', error);
      return;
    }

    console.log('✅ Migration completed successfully!');

    // Verify the table was created
    const { data: checkData, error: checkError } = await supabase
      .from('announcements')
      .select('*')
      .limit(1);

    if (checkError) {
      console.log('\n⚠️  Warning: Could not verify table creation');
      console.log('Error:', checkError.message);
    } else {
      console.log('\n✅ Verified: announcements table is now accessible');
    }
  } catch (err) {
    console.error('❌ Error:', err.message);
  }
}

runMigration();
