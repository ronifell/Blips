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

    console.log('Running soft delete migration for announcements...\n');

    // Add soft delete columns
    console.log('1. Adding deleted_at and deleted_by columns...');
    await client.query(`
      ALTER TABLE announcements
      ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP WITH TIME ZONE,
      ADD COLUMN IF NOT EXISTS deleted_by UUID REFERENCES users(id) ON DELETE SET NULL;
    `);
    console.log('✅ Columns added\n');

    // Create indexes
    console.log('2. Creating indexes...');
    await client.query(`
      CREATE INDEX IF NOT EXISTS idx_announcements_deleted_at ON announcements(deleted_at);
      CREATE INDEX IF NOT EXISTS idx_announcements_deleted_by ON announcements(deleted_by);
    `);
    console.log('✅ Indexes created\n');

    // Update RLS policy for SELECT
    console.log('3. Updating RLS policies...');
    await client.query(`
      DROP POLICY IF EXISTS "Users can view announcements based on visibility" ON announcements;
    `);

    await client.query(`
      CREATE POLICY "Users can view announcements based on visibility"
        ON announcements FOR SELECT
        USING (
          deleted_at IS NULL
          AND expires_at > NOW()
          AND (
            visibility = 'public'
            OR (
              visibility = 'followers_only'
              AND EXISTS (
                SELECT 1 FROM followers
                WHERE follower_id = auth.uid()
                  AND following_id = user_id
              )
            )
            OR user_id = auth.uid()
          )
        );
    `);
    console.log('✅ User view policy updated\n');

    // Add admin view policy
    console.log('4. Adding admin view policy...');
    try {
      await client.query(`
        CREATE POLICY "Admins can view all announcements including deleted"
          ON announcements FOR SELECT
          USING (
            EXISTS (
              SELECT 1 FROM users
              WHERE users.id = auth.uid()
              AND users.is_admin = true
            )
          );
      `);
      console.log('✅ Admin view policy added\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('ℹ️  Admin view policy already exists\n');
      } else {
        throw error;
      }
    }

    // Drop old delete policies
    console.log('5. Updating delete policies...');
    await client.query(`
      DROP POLICY IF EXISTS "Users can delete their own announcements" ON announcements;
      DROP POLICY IF EXISTS "Admins can delete any announcement" ON announcements;
    `);

    // Add soft delete UPDATE policies
    try {
      await client.query(`
        CREATE POLICY "Users can soft delete their own announcements"
          ON announcements FOR UPDATE
          USING (auth.uid() = user_id)
          WITH CHECK (auth.uid() = user_id);
      `);
      console.log('✅ User soft delete policy added');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('ℹ️  User soft delete policy already exists');
      } else {
        throw error;
      }
    }

    try {
      await client.query(`
        CREATE POLICY "Admins can soft delete any announcement"
          ON announcements FOR UPDATE
          USING (
            EXISTS (
              SELECT 1 FROM users
              WHERE users.id = auth.uid()
              AND users.is_admin = true
            )
          );
      `);
      console.log('✅ Admin soft delete policy added\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('ℹ️  Admin soft delete policy already exists\n');
      } else {
        throw error;
      }
    }

    // Add system cleanup policy
    console.log('6. Adding system cleanup policy...');
    try {
      await client.query(`
        CREATE POLICY "System can hard delete expired announcements"
          ON announcements FOR DELETE
          USING (expires_at <= NOW());
      `);
      console.log('✅ System cleanup policy added\n');
    } catch (error) {
      if (error.message.includes('already exists')) {
        console.log('ℹ️  System cleanup policy already exists\n');
      } else {
        throw error;
      }
    }

    // Add comments
    console.log('7. Adding column comments...');
    await client.query(`
      COMMENT ON COLUMN announcements.deleted_at IS 'Timestamp when announcement was soft-deleted (hidden from app but kept for records)';
      COMMENT ON COLUMN announcements.deleted_by IS 'Admin user who deleted this announcement';
    `);
    console.log('✅ Comments added\n');

    console.log('✅✅✅ Migration completed successfully! ✅✅✅');
    console.log('\nChanges made:');
    console.log('- Added deleted_at and deleted_by columns to announcements');
    console.log('- Updated RLS policies to hide soft-deleted announcements from users');
    console.log('- Admins can now view ALL announcements including deleted ones');
    console.log('- Delete operations now soft-delete (mark as deleted) instead of hard delete');
    console.log('- Reports and all records are preserved for moderation');

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error(error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDisconnected from database');
  }
}

runMigration();
