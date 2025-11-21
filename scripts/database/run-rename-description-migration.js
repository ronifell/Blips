const { Client } = require('pg');

const connectionString = 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres';

async function runMigration() {
  const client = new Client({
    connectionString: connectionString,
  });

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('✅ Connected!\n');

    console.log('Running migration to rename description to details...');

    // First check if the column exists
    const checkResult = await client.query(`
      SELECT column_name
      FROM information_schema.columns
      WHERE table_name = 'announcement_reports'
      AND column_name IN ('description', 'details')
    `);

    console.log('Current columns:', checkResult.rows.map(r => r.column_name));

    // Only run if description exists and details doesn't
    const hasDescription = checkResult.rows.some(r => r.column_name === 'description');
    const hasDetails = checkResult.rows.some(r => r.column_name === 'details');

    if (hasDescription && !hasDetails) {
      console.log('\nRenaming column from description to details...');

      await client.query(`
        ALTER TABLE announcement_reports
        RENAME COLUMN description TO details;
      `);

      await client.query(`
        COMMENT ON COLUMN announcement_reports.details IS 'Additional details provided by the reporter (renamed from description for consistency)';
      `);

      console.log('✅ Migration completed successfully!');
      console.log('The announcement_reports.description column has been renamed to details');
    } else if (hasDetails) {
      console.log('✅ Column already named "details" - migration already applied');
    } else if (!hasDescription) {
      console.log('⚠️  Neither description nor details column found');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDisconnected from database');
  }
}

runMigration();
