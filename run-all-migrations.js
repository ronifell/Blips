const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function runMigrations() {
  console.log('🚀 Running pending migrations...\n');

  // Migrations to run
  const migrations = [
    'fix_privacy_columns.sql',
    'create_profile_reports.sql',
    'add_user_banned_flag.sql',
  ];

  for (const migrationFile of migrations) {
    console.log(`\n📄 Running migration: ${migrationFile}`);
    const migrationPath = path.join(__dirname, 'supabase/migrations', migrationFile);

    if (!fs.existsSync(migrationPath)) {
      console.log(`⚠️  File not found: ${migrationPath}`);
      continue;
    }

    const sql = fs.readFileSync(migrationPath, 'utf8');

    // Try to execute via SQL Editor URL
    console.log('\n⚠️  Cannot execute SQL directly via Supabase client.');
    console.log('Please run this migration in the Supabase SQL Editor:');
    console.log(`https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql`);
    console.log('\n--- SQL to run ---');
    console.log(sql);
    console.log('\n--- End of SQL ---\n');
  }

  console.log('\n✨ To apply these migrations:');
  console.log('1. Go to https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql');
  console.log('2. Copy and paste each migration SQL above');
  console.log('3. Click "Run" to execute');
  console.log('\nAlternatively, you can use the Supabase CLI:');
  console.log('  supabase db push');
}

runMigrations();
