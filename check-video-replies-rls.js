const { Client } = require('pg');

async function checkVideoRepliesRLS() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check RLS status on video_replies
    console.log('=== video_replies RLS Status ===');
    const rlsStatus = await client.query(`
      SELECT
        schemaname,
        tablename,
        rowsecurity as rls_enabled
      FROM pg_tables
      WHERE tablename = 'video_replies';
    `);
    console.log('RLS Enabled:', rlsStatus.rows[0]?.rls_enabled);

    // Check all policies
    console.log('\n=== video_replies Policies ===');
    const policies = await client.query(`
      SELECT
        policyname,
        cmd,
        permissive,
        roles,
        qual,
        with_check
      FROM pg_policies
      WHERE tablename = 'video_replies'
      ORDER BY cmd, policyname;
    `);

    policies.rows.forEach(policy => {
      console.log(`\nPolicy: ${policy.policyname}`);
      console.log(`  Command: ${policy.cmd}`);
      console.log(`  Permissive: ${policy.permissive}`);
      console.log(`  Roles: ${policy.roles}`);
      if (policy.qual) console.log(`  USING: ${policy.qual}`);
      if (policy.with_check) console.log(`  WITH CHECK: ${policy.with_check}`);
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkVideoRepliesRLS();
