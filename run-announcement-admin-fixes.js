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

    console.log('Running migration to fix announcement reports and admin delete...\n');

    // Add reviewed_at and reviewed_by columns
    console.log('1. Adding reviewed_by and reviewed_at columns...');
    await client.query(`
      ALTER TABLE announcement_reports
      ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMP WITH TIME ZONE;
    `);
    console.log('✅ Columns added\n');

    // Create index
    console.log('2. Creating index...');
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_announcement_reports_reviewed_by ON announcement_reports(reviewed_by);
    `);
    console.log('✅ Index created\n');

    // Add admin delete policy for announcements
    console.log('3. Adding admin delete policy for announcements...');
    try {
      await client.query(`
        CREATE POLICY "Admins can delete any announcement"
          ON announcements FOR DELETE
          USING (
            EXISTS (
              SELECT 1 FROM users
              WHERE users.id = auth.uid()
              AND users.is_admin = true
            )
          );
      `);
      console.log('✅ Admin delete policy added\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('ℹ️  Admin delete policy already exists\n');
      } else {
        throw error;
      }
    }

    // Add admin update policy for announcement_reports
    console.log('4. Adding admin update policy for announcement_reports...');
    try {
      await client.query(`
        CREATE POLICY "Admins can update announcement reports"
          ON announcement_reports FOR UPDATE
          USING (
            EXISTS (
              SELECT 1 FROM users
              WHERE users.id = auth.uid()
              AND users.is_admin = true
            )
          );
      `);
      console.log('✅ Admin update policy added\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('ℹ️  Admin update policy already exists\n');
      } else {
        throw error;
      }
    }

    // Add comments
    console.log('5. Adding column comments...');
    await client.query(`
      COMMENT ON COLUMN announcement_reports.reviewed_by IS 'Admin user who reviewed this report';
      COMMENT ON COLUMN announcement_reports.reviewed_at IS 'Timestamp when report was reviewed';
    `);
    console.log('✅ Comments added\n');

    console.log('✅✅✅ Migration completed successfully! ✅✅✅');
    console.log('\nChanges made:');
    console.log('- Added reviewed_by and reviewed_at columns to announcement_reports');
    console.log('- Added admin delete policy for announcements');
    console.log('- Added admin update policy for announcement_reports');
    console.log('\nAdmins can now:');
    console.log('- Delete any announcement from the admin dashboard');
    console.log('- Update announcement report status with reviewed_at tracking');

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDisconnected from database');
  }
}

runMigration();
