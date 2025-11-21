const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// Supabase connection details
const pool = new Pool({
  host: 'aws-0-us-west-1.pooler.supabase.com',
  port: 6543,
  database: 'postgres',
  user: 'postgres.obtsdsztblemlbvcrcdy',
  password: 'jefror-vujbib-siknI0',
  ssl: { rejectUnauthorized: false }
});

async function runMigration() {
  let client;
  try {
    console.log('Connecting to database...');
    client = await pool.connect();
    console.log('✅ Connected!\n');

    // Read the migration file
    const migrationPath = path.join(__dirname, 'supabase', 'migrations', '20251026000000_create_announcements_system.sql');
    const sql = fs.readFileSync(migrationPath, 'utf8');

    console.log('Running announcements migration...\n');

    // Execute the SQL
    await client.query(sql);

    console.log('✅ Migration completed successfully!\n');

    // Verify the table was created
    const result = await client.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'announcements'");

    if (result.rows.length > 0) {
      console.log('✅ Verified: announcements table exists');

      // Check if there are any rows
      const countResult = await client.query('SELECT COUNT(*) FROM announcements');
      console.log(`   Announcements count: ${countResult.rows[0].count}`);
    } else {
      console.log('⚠️  Warning: Could not verify table creation');
    }

  } catch (err) {
    console.error('❌ Error:', err.message);
    console.error('Details:', err.detail || '');
  } finally {
    if (client) {
      client.release();
    }
    await pool.end();
  }
}

runMigration();
