const { Client } = require('pg');

async function checkAllRLS() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Get all tables with RLS enabled
    console.log('=== Tables with RLS enabled ===');
    const rlsTables = await client.query(`
      SELECT
        schemaname,
        tablename,
        rowsecurity as rls_enabled
      FROM pg_tables
      WHERE schemaname IN ('public', 'auth')
        AND rowsecurity = true
      ORDER BY schemaname, tablename;
    `);

    if (rlsTables.rows.length > 0) {
      console.log(`Found ${rlsTables.rows.length} tables with RLS enabled:\n`);
      rlsTables.rows.forEach(table => {
        console.log(`  - ${table.schemaname}.${table.tablename}`);
      });
    } else {
      console.log('No tables with RLS enabled');
    }

    // Get all RLS policies
    console.log('\n=== All RLS Policies ===');
    const policies = await client.query(`
      SELECT
        schemaname,
        tablename,
        policyname,
        permissive,
        roles,
        cmd,
        qual,
        with_check
      FROM pg_policies
      WHERE schemaname IN ('public', 'auth')
      ORDER BY schemaname, tablename, policyname;
    `);

    if (policies.rows.length > 0) {
      console.log(`Found ${policies.rows.length} RLS policies:\n`);
      policies.rows.forEach(policy => {
        console.log(`\nTable: ${policy.schemaname}.${policy.tablename}`);
        console.log(`  Policy: ${policy.policyname}`);
        console.log(`  Command: ${policy.cmd}`);
        console.log(`  Permissive: ${policy.permissive}`);
        console.log(`  Roles: ${policy.roles}`);
        if (policy.qual) console.log(`  USING: ${policy.qual}`);
        if (policy.with_check) console.log(`  WITH CHECK: ${policy.with_check}`);
      });
    } else {
      console.log('No RLS policies found');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkAllRLS();
