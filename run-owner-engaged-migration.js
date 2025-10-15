const { Client } = require('pg');
const fs = require('fs');

const connectionString = 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres';

async function executeSQLFile() {
  const client = new Client({
    connectionString,
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔗 Connecting to database...\n');
    await client.connect();
    console.log('✅ Connected successfully!\n');

    const sqlFile = 'supabase/migrations/20251014000001_create_owner_engaged_notifications.sql';
    console.log(`📄 Reading SQL from: ${sqlFile}\n`);
    const sql = fs.readFileSync(sqlFile, 'utf8');

    console.log('🔄 Executing SQL...\n');
    const result = await client.query(sql);

    console.log('✅ SQL executed successfully!\n');
    console.log('Result:', result);

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n✅ Connection closed');
  }
}

executeSQLFile();
