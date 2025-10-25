const { Client } = require('pg');

async function checkUsersRLS() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check users table policies
    console.log('=== Checking SELECT policies on users table ===');
    const usersPolicies = await client.query(`
      SELECT
        policyname,
        cmd,
        qual,
        with_check
      FROM pg_policies
      WHERE tablename = 'users' AND cmd = 'SELECT';
    `);
    console.log('Users SELECT policies:', JSON.stringify(usersPolicies.rows, null, 2));

    // Check blips table SELECT policies
    console.log('\n=== Checking SELECT policies on blips table ===');
    const blipsPolicies = await client.query(`
      SELECT
        policyname,
        cmd,
        qual,
        with_check
      FROM pg_policies
      WHERE tablename = 'blips' AND cmd = 'SELECT';
    `);
    console.log('Blips SELECT policies:', JSON.stringify(blipsPolicies.rows, null, 2));

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkUsersRLS();
