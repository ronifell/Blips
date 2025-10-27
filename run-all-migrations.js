const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function runMigrations() {
  console.log('🚀 Running Announcements Migrations\n');
  console.log('=' .repeat(60) + '\n');

  // Migrations to run for announcements system
  const migrations = [
    '20251026000000_create_announcements_system.sql',
    '20251027000000_add_announcement_likes_and_reports.sql',
  ];

  for (const migrationFile of migrations) {
    console.log(`📄 Migration: ${migrationFile}\n`);
    const migrationPath = path.join(__dirname, 'supabase/migrations', migrationFile);

    if (!fs.existsSync(migrationPath)) {
      console.log(`❌ File not found: ${migrationPath}\n`);
      continue;
    }

    const sql = fs.readFileSync(migrationPath, 'utf8');

    console.log('⚠️  Cannot execute SQL directly via Supabase JS client.');
    console.log('   SQL needs to be run in Supabase Dashboard SQL Editor.\n');
    console.log(`   URL: https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql\n`);
    console.log('   Copy the SQL below and paste it into the editor:\n');
    console.log('─'.repeat(60));
    console.log(sql.substring(0, 500) + '\n... (truncated, see full file)\n');
    console.log('─'.repeat(60));
    console.log('\n');
  }

  console.log('=' .repeat(60));
  console.log('\n✨ To apply these migrations:\n');
  console.log('1. Open: https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql');
  console.log('2. Copy the FULL content of each migration file:');
  console.log('   - supabase/migrations/20251026000000_create_announcements_system.sql');
  console.log('   - supabase/migrations/20251027000000_add_announcement_likes_and_reports.sql');
  console.log('3. Paste each one into the SQL Editor');
  console.log('4. Click "Run" to execute\n');
  console.log('After running, the Explorer tab will show ONLY announcements (not blips)!\n');
}

runMigrations();
