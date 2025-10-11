const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function checkUsersPolicies() {
  try {
    await client.connect();
    console.log('✅ Connected to database');

    // Check users table policies
    const result = await client.query(`
      SELECT policyname, cmd, qual::text, with_check::text
      FROM pg_policies
      WHERE tablename = 'users'
      ORDER BY policyname;
    `);

    console.log('\n📋 Users Table RLS Policies:');
    console.log('==============================');
    result.rows.forEach(row => {
      console.log(`\nPolicy: ${row.policyname}`);
      console.log(`Command: ${row.cmd}`);
      console.log(`USING: ${row.qual || 'null'}`);
      console.log(`WITH CHECK: ${row.with_check || 'null'}`);
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkUsersPolicies();
