const { Client } = require('pg');

const connectionString = 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres';

async function runMigration() {
  const client = new Client({ connectionString });

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('✓ Connected');

    const sql = `
      CREATE POLICY "Admins can view all announcement reports"
        ON announcement_reports FOR SELECT
        USING (
          EXISTS (
            SELECT 1 FROM users
            WHERE users.id = auth.uid()
            AND users.is_admin = true
          )
        );
    `;

    console.log('Running migration...');
    await client.query(sql);
    console.log('✅ Migration completed successfully!');
    console.log('Admins can now view all announcement reports.');

  } catch (error) {
    if (error.message.includes('already exists')) {
      console.log('✓ Policy already exists - migration already applied');
    } else {
      console.error('❌ Error running migration:', error.message);
      process.exit(1);
    }
  } finally {
    await client.end();
  }
}

runMigration();
