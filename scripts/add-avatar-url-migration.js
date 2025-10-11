const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.gxBB4iHN0xWjKP4vQmE9fkZ6iD7uRYxRgqkRh0m6haI';

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  db: { schema: 'public' },
  auth: { persistSession: false }
});

async function runMigration() {
  console.log('🚀 Running avatar_url migration...\n');

  // Read the migration file
  const migrationPath = path.join(__dirname, '../supabase/migrations/add_avatar_url_to_users.sql');
  const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

  console.log('Migration SQL:');
  console.log(migrationSQL);
  console.log('\nExecuting...\n');

  // Execute the migration using the service role client
  // We'll use the REST API to execute raw SQL
  const { data, error } = await supabase.rpc('exec_sql', {
    sql: migrationSQL
  });

  if (error) {
    console.error('❌ Migration failed:', error.message);
    console.error('Full error:', error);

    // Try a simpler approach - just add the column directly
    console.log('\n🔄 Trying direct column addition...');

    const { data: data2, error: error2 } = await supabase.rpc('exec_sql', {
      sql: 'ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;'
    });

    if (error2) {
      console.error('❌ Direct approach also failed:', error2.message);
      process.exit(1);
    } else {
      console.log('✅ avatar_url column added successfully!');
    }
  } else {
    console.log('✅ Migration completed successfully!');
    console.log('Result:', data);
  }

  console.log('\n✨ Done!');
}

runMigration().catch(err => {
  console.error('Failed:', err.message);
  process.exit(1);
});
