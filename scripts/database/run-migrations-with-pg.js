const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

// Direct database connection (not pooler)
const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  database: 'postgres',
  user: 'postgres',
  password: 'jefror-vujbib-siknI0',
  ssl: { rejectUnauthorized: false }
});

async function runMigrations() {
  try {
    console.log('🔌 Connecting to database...\n');
    await client.connect();
    console.log('✅ Connected!\n');

    // Migration 1: Create announcements system
    console.log('📄 Running Migration 1: Create Announcements System\n');
    const migration1Path = path.join(__dirname, 'supabase/migrations/20251026000000_create_announcements_system.sql');
    const migration1SQL = fs.readFileSync(migration1Path, 'utf8');

    await client.query(migration1SQL);
    console.log('✅ Migration 1 completed successfully!\n');

    // Migration 2: Add likes and reports
    console.log('📄 Running Migration 2: Add Announcement Likes and Reports\n');
    const migration2Path = path.join(__dirname, 'supabase/migrations/20251027000000_add_announcement_likes_and_reports.sql');
    const migration2SQL = fs.readFileSync(migration2Path, 'utf8');

    await client.query(migration2SQL);
    console.log('✅ Migration 2 completed successfully!\n');

    // Verify tables exist
    console.log('🔍 Verifying tables...\n');
    const tables = ['announcements', 'announcement_views', 'announcement_likes', 'announcement_reports'];

    for (const table of tables) {
      const result = await client.query(`SELECT COUNT(*) FROM ${table}`);
      console.log(`✅ Table '${table}' exists - ${result.rows[0].count} rows`);
    }

    console.log('\n🎉 All migrations completed successfully!');
    console.log('✨ Explorer will now show ONLY announcements (not blips)!\n');

  } catch (error) {
    console.error('\n❌ Error running migrations:', error.message);
    console.error('Details:', error);
  } finally {
    await client.end();
  }
}

runMigrations();
