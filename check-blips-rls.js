const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function checkBlipsRLS() {
  try {
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('📋 RLS status on blips table:');
    const rlsStatus = await client.query(`
      SELECT tablename, rowsecurity
      FROM pg_tables
      WHERE schemaname = 'public' AND tablename = 'blips';
    `);

    console.log(`  blips table RLS enabled: ${rlsStatus.rows[0]?.rowsecurity}`);

    console.log('\n📋 Current policies on blips table:');
    const policies = await client.query(`
      SELECT policyname, cmd, qual::text, with_check::text
      FROM pg_policies
      WHERE tablename = 'blips'
      ORDER BY cmd, policyname;
    `);

    if (policies.rows.length === 0) {
      console.log('  ⚠️  No policies found on blips table!');
    } else {
      policies.rows.forEach(row => {
        console.log(`\n  - ${row.policyname} (${row.cmd})`);
        if (row.qual) console.log(`      USING: ${row.qual}`);
        if (row.with_check) console.log(`      WITH CHECK: ${row.with_check}`);
      });
    }

    console.log('\n📊 Testing direct blips query:');
    const blipsCount = await client.query(`SELECT COUNT(*) FROM blips;`);
    console.log(`  Total blips in database: ${blipsCount.rows[0].count}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkBlipsRLS();
