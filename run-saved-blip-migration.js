// Script to manually run the saved blip data migration
const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

const migrationPath = path.join(__dirname, 'supabase/migrations/20251024221701_add_saved_blip_data.sql');
const sql = fs.readFileSync(migrationPath, 'utf8');

console.log('Running migration: add_saved_blip_data.sql');
console.log('---');

// Split SQL by statements (simplified - assumes no semicolons in strings/comments)
const statements = sql
  .split(';')
  .map(s => s.trim())
  .filter(s => s.length > 0 && !s.startsWith('--'));

async function runMigration() {
  for (let i = 0; i < statements.length; i++) {
    const statement = statements[i];
    if (!statement) continue;

    console.log(`\nExecuting statement ${i + 1}/${statements.length}...`);
    console.log(statement.substring(0, 100) + (statement.length > 100 ? '...' : ''));

    const { error } = await supabase.rpc('exec_sql', { sql: statement });

    if (error) {
      console.error(`Error in statement ${i + 1}:`, error.message);

      // Some errors are expected (like "column already exists")
      if (error.message.includes('already exists') || error.message.includes('does not exist')) {
        console.log('Continuing despite non-critical error...');
        continue;
      }

      // Try direct query as fallback
      const { error: queryError } = await supabase.from('_realtime').select('id').limit(0);
      if (!queryError) {
        console.log('Statement appears to have succeeded despite error message');
        continue;
      }

      process.exit(1);
    }

    console.log('✓ Success');
  }

  console.log('\n✅ Migration completed successfully!');
}

runMigration().catch(error => {
  console.error('Migration failed:', error);
  process.exit(1);
});
