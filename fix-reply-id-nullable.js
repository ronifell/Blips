const { Client } = require('pg');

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

async function checkAndFix() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // First check current constraint
    console.log('🔍 Checking current constraint on reply_id column...\n');
    const checkQuery = `
      SELECT column_name, is_nullable, data_type
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'video_reply_reports'
        AND column_name = 'reply_id';
    `;

    const checkResult = await client.query(checkQuery);
    console.log('Current state:', checkResult.rows[0]);
    console.log('');

    if (checkResult.rows[0].is_nullable === 'NO') {
      console.log('📝 reply_id is NOT NULL, changing to allow NULL values...\n');

      const alterQuery = `
        ALTER TABLE public.video_reply_reports
        ALTER COLUMN reply_id DROP NOT NULL;
      `;

      await client.query(alterQuery);
      console.log('✅ Successfully changed reply_id to allow NULL values!');
      console.log('✅ Now video replies can be deleted without deleting reports');
    } else {
      console.log('✅ reply_id already allows NULL values - no changes needed');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkAndFix();
