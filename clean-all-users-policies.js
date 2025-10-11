const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function cleanAllUsersPolicies() {
  try {
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('📋 Current policies on users table:');
    const currentPolicies = await client.query(`
      SELECT policyname, cmd, qual::text
      FROM pg_policies
      WHERE tablename = 'users'
      ORDER BY cmd, policyname;
    `);

    currentPolicies.rows.forEach(row => {
      console.log(`  - ${row.policyname} (${row.cmd}): ${row.qual}`);
    });

    console.log('\n🔧 Removing ALL existing policies...');

    // Drop all existing policies
    for (const policy of currentPolicies.rows) {
      await client.query(`DROP POLICY IF EXISTS "${policy.policyname}" ON users;`);
      console.log(`  ✅ Dropped "${policy.policyname}"`);
    }

    console.log('\n🔧 Creating clean, minimal policies...');

    // SELECT: Anyone authenticated can view all profiles
    await client.query(`
      CREATE POLICY "users_select"
      ON users FOR SELECT
      TO authenticated
      USING (true);
    `);
    console.log('  ✅ Created "users_select" (SELECT)');

    // INSERT: Users can only insert their own profile
    await client.query(`
      CREATE POLICY "users_insert"
      ON users FOR INSERT
      TO authenticated
      WITH CHECK (auth.uid() = id);
    `);
    console.log('  ✅ Created "users_insert" (INSERT)');

    // UPDATE: Users can only update their own profile
    await client.query(`
      CREATE POLICY "users_update"
      ON users FOR UPDATE
      TO authenticated
      USING (auth.uid() = id)
      WITH CHECK (auth.uid() = id);
    `);
    console.log('  ✅ Created "users_update" (UPDATE)');

    console.log('\n📋 Final policies on users table:');
    const newPolicies = await client.query(`
      SELECT policyname, cmd, qual::text, with_check::text
      FROM pg_policies
      WHERE tablename = 'users'
      ORDER BY cmd, policyname;
    `);

    newPolicies.rows.forEach(row => {
      console.log(`  - ${row.policyname} (${row.cmd})`);
      console.log(`      USING: ${row.qual}`);
      if (row.with_check) {
        console.log(`      WITH CHECK: ${row.with_check}`);
      }
    });

    console.log('\n✅ All policies cleaned and simplified!');

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

cleanAllUsersPolicies();
