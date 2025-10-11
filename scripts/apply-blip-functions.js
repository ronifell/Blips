const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

// Use direct connection instead of pooler for DDL statements
const connectionString = 'postgresql://postgres.obtsdsztblemlbvcrcdy:OurTimeOnEarth001!@aws-0-us-west-1.pooler.supabase.com:5432/postgres';

async function runMigration() {
  const client = new Client({ connectionString });

  try {
    console.log('🔌 Connecting to Supabase...');
    await client.connect();
    console.log('✅ Connected!\n');

    const migrationPath = path.join(__dirname, '../supabase/migrations/add_blip_management_functions.sql');
    const sql = fs.readFileSync(migrationPath, 'utf-8');

    console.log('📝 Running migration...\n');
    await client.query(sql);

    console.log('✅ Migration completed successfully!');
    console.log('\nCreated functions:');
    console.log('  - update_blip(p_blip_id, p_user_id, ...)');
    console.log('  - delete_blip(p_blip_id, p_user_id)');
    console.log('  - get_scheduled_blips(p_user_id)');

  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

runMigration();
