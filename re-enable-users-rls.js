const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function reEnableUsersRLS() {
  try {
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('🔧 Re-enabling RLS on users table...');
    await client.query(`ALTER TABLE users ENABLE ROW LEVEL SECURITY;`);
    console.log('✅ RLS re-enabled on users table');

    console.log('\n📋 RLS status:');
    const result = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public' AND tablename = 'users';
    `);

    console.log(`  users table RLS enabled: ${result.rows[0].rowsecurity}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

reEnableUsersRLS();
