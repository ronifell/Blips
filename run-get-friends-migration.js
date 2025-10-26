const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  database: 'postgres',
  user: 'postgres',
  password: 'jefror-vujbib-siknI0',
  ssl: {
    rejectUnauthorized: false
  }
});

async function runMigration() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    const migrationPath = path.join(__dirname, 'supabase', 'migrations', '20251025000002_add_get_friends_function.sql');
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    console.log('🚀 Running get_friends function migration...\n');

    await client.query(migrationSQL);

    console.log('✅ Migration completed successfully!\n');

    // Verify the function exists
    console.log('🔍 Verifying function creation:\n');

    const functionCheck = await client.query(`
      SELECT routine_name, routine_type
      FROM information_schema.routines
      WHERE routine_schema = 'public' AND routine_name = 'get_friends';
    `);

    if (functionCheck.rows.length > 0) {
      console.log('✅ get_friends function created successfully\n');
    }

  } catch (error) {
    console.error('❌ Migration error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('🔌 Database connection closed');
  }
}

runMigration();
