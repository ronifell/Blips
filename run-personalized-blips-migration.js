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

    // Read the migration file
    const migrationPath = path.join(__dirname, 'supabase', 'migrations', '20251025000001_add_personalized_blips.sql');
    const migrationSQL = fs.readFileSync(migrationPath, 'utf8');

    console.log('🚀 Running personalized blips migration...\n');

    await client.query(migrationSQL);

    console.log('✅ Migration completed successfully!\n');

    // Verify the changes
    console.log('🔍 Verifying schema changes:\n');

    // Check users table for new column
    const usersCheck = await client.query(`
      SELECT column_name, data_type, column_default
      FROM information_schema.columns
      WHERE table_name = 'users' AND column_name = 'allow_personalized_blips_from';
    `);

    if (usersCheck.rows.length > 0) {
      console.log('✅ Added allow_personalized_blips_from to users table');
      console.log(`   Type: ${usersCheck.rows[0].data_type}, Default: ${usersCheck.rows[0].column_default}\n`);
    }

    // Check blips table for new column
    const blipsCheck = await client.query(`
      SELECT column_name, data_type, column_default
      FROM information_schema.columns
      WHERE table_name = 'blips' AND column_name = 'is_personalized';
    `);

    if (blipsCheck.rows.length > 0) {
      console.log('✅ Added is_personalized to blips table');
      console.log(`   Type: ${blipsCheck.rows[0].data_type}, Default: ${blipsCheck.rows[0].column_default}\n`);
    }

    // Check for blip_recipients table
    const tableCheck = await client.query(`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'blip_recipients';
    `);

    if (tableCheck.rows.length > 0) {
      console.log('✅ Created blip_recipients table');

      // Get column info
      const columnsCheck = await client.query(`
        SELECT column_name, data_type
        FROM information_schema.columns
        WHERE table_name = 'blip_recipients'
        ORDER BY ordinal_position;
      `);

      console.log('   Columns:');
      columnsCheck.rows.forEach(col => {
        console.log(`     - ${col.column_name}: ${col.data_type}`);
      });
      console.log('');
    }

    // Check for the function
    const functionCheck = await client.query(`
      SELECT routine_name FROM information_schema.routines
      WHERE routine_schema = 'public' AND routine_name = 'can_send_personalized_blip';
    `);

    if (functionCheck.rows.length > 0) {
      console.log('✅ Created can_send_personalized_blip function\n');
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
