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
    const migrationPath = path.join(__dirname, 'supabase/migrations/20251025000005_fix_get_friends_include_blips_permission.sql');
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    console.log('Applying migration: fix_get_friends_include_blips_permission.sql');
    console.log('SQL:', migrationSQL.substring(0, 200) + '...\n');

    // Execute the migration
    await client.query(migrationSQL);
    console.log('✅ Migration applied successfully!\n');

    // Test the function to verify it now returns the allow_personalized_blips_from field
    console.log('Testing get_friends function...');
    const testQuery = `
      SELECT * FROM get_friends((SELECT id FROM users LIMIT 1))
      LIMIT 3;
    `;

    const testResult = await client.query(testQuery);
    console.log(`\nFunction now returns ${Object.keys(testResult.rows[0] || {}).length} columns:`);
    if (testResult.rows.length > 0) {
      console.log('Columns:', Object.keys(testResult.rows[0]).join(', '));
      console.log('\nSample data:');
      testResult.rows.forEach(row => {
        console.log(`  - ${row.username}: allow_personalized_blips_from = ${row.allow_personalized_blips_from}`);
      });
    } else {
      console.log('  (No friends found for test user)');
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
