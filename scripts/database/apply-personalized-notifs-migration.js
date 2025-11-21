const { Client } = require('pg');
const fs = require('fs');
const path = require('path');

async function applyMigration() {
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

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('Connected successfully!\n');

    // Read the migration file
    const migrationPath = path.join(__dirname, 'supabase/migrations/20251025000006_create_personalized_blip_notifications.sql');
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    console.log('Applying migration: create_personalized_blip_notifications.sql');
    console.log('SQL:', migrationSQL.substring(0, 200) + '...\n');

    // Execute the migration
    await client.query(migrationSQL);
    console.log('✅ Migration applied successfully!\n');

    // Test the table exists
    console.log('Verifying table was created...');
    const testQuery = `
      SELECT table_name
      FROM information_schema.tables
      WHERE table_schema = 'public'
      AND table_name = 'personalized_blip_notifications';
    `;

    const testResult = await client.query(testQuery);
    if (testResult.rows.length > 0) {
      console.log('✅ Table created successfully:', testResult.rows[0].table_name);
    } else {
      console.log('❌ Table not found');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDatabase connection closed.');
  }
}

applyMigration();
