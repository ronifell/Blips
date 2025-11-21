const { Client } = require('pg');

const connectionString = 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres';
const fs = require('fs');

async function runMigration() {
  const client = new Client({ connectionString });

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('✅ Connected!\n');

    console.log('Updating announcement functions for soft delete...\n');

    const sql = fs.readFileSync('supabase/migrations/20251028130000_update_announcement_functions_for_soft_delete.sql', 'utf8');
    
    await client.query(sql);
    
    console.log('✅ Function updated successfully!\n');
    console.log('get_announcements_near_location now excludes soft-deleted announcements');

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDisconnected from database');
  }
}

runMigration();
