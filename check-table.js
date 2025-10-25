const { Client } = require('pg');

async function checkTable() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check if table exists
    const tableCheck = await client.query(`
      SELECT EXISTS (
        SELECT FROM information_schema.tables
        WHERE table_schema = 'public'
        AND table_name = 'video_replies'
      );
    `);
    console.log('Table exists:', tableCheck.rows[0].exists);

    if (tableCheck.rows[0].exists) {
      // Check RLS status
      const rlsCheck = await client.query(`
        SELECT relrowsecurity
        FROM pg_class
        WHERE relname = 'video_replies' AND relnamespace = 'public'::regnamespace;
      `);
      console.log('RLS enabled:', rlsCheck.rows[0]?.relrowsecurity);

      // Check policies
      const policies = await client.query(`
        SELECT policyname, cmd, qual, with_check
        FROM pg_policies
        WHERE tablename = 'video_replies';
      `);
      console.log('\nPolicies:');
      console.log(policies.rows);

      // Check table structure
      const columns = await client.query(`
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_name = 'video_replies'
        ORDER BY ordinal_position;
      `);
      console.log('\nColumns:');
      console.log(columns.rows);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkTable();
