const { Client } = require('pg');
const fs = require('fs');

const connectionString = 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres';

async function executeMigration() {
  const client = new Client({
    connectionString: connectionString,
    ssl: {
      rejectUnauthorized: false
    }
  });

  try {
    console.log('📡 Connecting to Supabase database...\n');
    await client.connect();
    console.log('✅ Connected!\n');

    const sql = fs.readFileSync('supabase/migrations/20251013140000_create_get_friends_count_function.sql', 'utf8');

    console.log('📝 Executing migration...\n');
    await client.query(sql);

    console.log('✅ Migration executed successfully!\n');
    console.log('The get_friends_count function has been created.');
    console.log('Friends count should now display correctly on all profiles.\n');

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
  }
}

executeMigration();
