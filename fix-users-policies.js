const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function fixUsersPolicies() {
  try {
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('📋 Current policies on users table:');
    const currentPolicies = await client.query(`
      SELECT policyname, cmd, qual::text
      FROM pg_policies
      WHERE tablename = 'users'
      ORDER BY policyname;
    `);

    currentPolicies.rows.forEach(row => {
      console.log(`  - ${row.policyname} (${row.cmd}): ${row.qual}`);
    });

    console.log('\n🔧 Removing duplicate SELECT policies...');

    // Drop both SELECT policies
    await client.query(`DROP POLICY IF EXISTS "Allow authenticated SELECT users" ON users;`);
    console.log('  ✅ Dropped "Allow authenticated SELECT users"');

    await client.query(`DROP POLICY IF EXISTS "Users can view all profiles" ON users;`);
    console.log('  ✅ Dropped "Users can view all profiles"');

    // Create single, simple SELECT policy
    await client.query(`
      CREATE POLICY "authenticated_users_can_view_profiles"
      ON users FOR SELECT
      TO authenticated
      USING (true);
    `);
    console.log('  ✅ Created "authenticated_users_can_view_profiles"');

    console.log('\n📋 New policies on users table:');
    const newPolicies = await client.query(`
      SELECT policyname, cmd, qual::text
      FROM pg_policies
      WHERE tablename = 'users'
      ORDER BY policyname;
    `);

    newPolicies.rows.forEach(row => {
      console.log(`  - ${row.policyname} (${row.cmd}): ${row.qual}`);
    });

    console.log('\n✅ Policies fixed!');

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

fixUsersPolicies();
