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

async function checkAllowVideoReplies() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('🔍 Checking allow_video_replies column on all blips...\n');

    const query = `
      SELECT
        id,
        user_id,
        allow_video_replies,
        created_at
      FROM blips
      WHERE allow_video_replies = FALSE
      ORDER BY created_at DESC
      LIMIT 20;
    `;

    const result = await client.query(query);

    console.log(`📊 Found ${result.rows.length} blips with allow_video_replies = FALSE:\n`);

    if (result.rows.length > 0) {
      for (const row of result.rows) {
        console.log(`Blip ID: ${row.id}`);
        console.log(`  User ID: ${row.user_id}`);
        console.log(`  allow_video_replies: ${row.allow_video_replies}`);
        console.log(`  Created: ${row.created_at}`);
        console.log('');
      }
    } else {
      console.log('✅ All blips allow video replies!');
    }

    // Also check if the column exists and what the default is
    console.log('\n🔍 Checking column schema...\n');

    const schemaQuery = `
      SELECT
        column_name,
        data_type,
        column_default,
        is_nullable
      FROM information_schema.columns
      WHERE table_schema = 'public'
        AND table_name = 'blips'
        AND column_name = 'allow_video_replies';
    `;

    const schemaResult = await client.query(schemaQuery);

    if (schemaResult.rows.length > 0) {
      console.log('Column exists:');
      console.log(schemaResult.rows[0]);
    } else {
      console.log('❌ Column does not exist!');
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

checkAllowVideoReplies();
