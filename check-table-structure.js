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

async function checkTableStructure() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check if video_replies table exists
    console.log('🔍 Checking if video_replies table exists...');
    const tableExistsQuery = `
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'video_replies'
      );
    `;

    const existsResult = await client.query(tableExistsQuery);
    const tableExists = existsResult.rows[0].exists;

    if (!tableExists) {
      console.log('❌ video_replies table does NOT exist!');
      console.log('This explains why video replies are not working.\n');
      return;
    }

    console.log('✅ video_replies table exists\n');

    // Get the table structure
    console.log('📋 Getting video_replies table structure:');
    const structureQuery = `
      SELECT
        column_name,
        data_type,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name = 'video_replies'
      ORDER BY ordinal_position;
    `;

    const result = await client.query(structureQuery);

    console.log('\nColumns in video_replies table:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    for (const row of result.rows) {
      console.log(`${row.column_name.padEnd(25)} ${row.data_type.padEnd(20)} ${row.is_nullable === 'YES' ? 'NULL' : 'NOT NULL'}`);
    }

    // Get count of records
    console.log('\n📊 Counting records...');
    const countResult = await client.query('SELECT COUNT(*) FROM video_replies;');
    console.log(`Total video replies in database: ${countResult.rows[0].count}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkTableStructure();
