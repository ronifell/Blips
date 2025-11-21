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

async function checkReportsTable() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check if video_reply_reports table exists
    console.log('🔍 Checking if video_reply_reports table exists...');
    const tableExistsQuery = `
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'video_reply_reports'
      );
    `;

    const existsResult = await client.query(tableExistsQuery);
    const tableExists = existsResult.rows[0].exists;

    if (!tableExists) {
      console.log('❌ video_reply_reports table does NOT exist!');
      console.log('This explains why reporting is failing.\n');
      return;
    }

    console.log('✅ video_reply_reports table exists\n');

    // Get the table structure
    console.log('📋 Getting video_reply_reports table structure:');
    const structureQuery = `
      SELECT
        column_name,
        data_type,
        is_nullable,
        column_default
      FROM information_schema.columns
      WHERE table_schema = 'public'
      AND table_name = 'video_reply_reports'
      ORDER BY ordinal_position;
    `;

    const result = await client.query(structureQuery);

    console.log('\nColumns in video_reply_reports table:');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    for (const row of result.rows) {
      console.log(`${row.column_name.padEnd(25)} ${row.data_type.padEnd(20)} ${row.is_nullable === 'YES' ? 'NULL' : 'NOT NULL'}`);
    }

    // Check foreign key constraints
    console.log('\n🔗 Checking foreign key constraints:');
    const fkQuery = `
      SELECT
        tc.constraint_name,
        kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_schema = 'public'
        AND tc.table_name = 'video_reply_reports';
    `;

    const fkResult = await client.query(fkQuery);
    if (fkResult.rows.length === 0) {
      console.log('No foreign key constraints found.');
    } else {
      for (const row of fkResult.rows) {
        console.log(`\n  ${row.constraint_name}:`);
        console.log(`    ${row.column_name} -> ${row.foreign_table_name}.${row.foreign_column_name}`);
      }
    }

    // Get count of records
    console.log('\n📊 Counting records...');
    const countResult = await client.query('SELECT COUNT(*) FROM video_reply_reports;');
    console.log(`Total video reply reports in database: ${countResult.rows[0].count}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkReportsTable();
