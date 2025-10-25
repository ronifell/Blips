const { Client } = require('pg');

async function checkConstraints() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check foreign key constraints on video_replies
    const fkConstraints = await client.query(`
      SELECT
        tc.constraint_name,
        tc.table_name,
        kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_name='video_replies';
    `);

    console.log('Foreign Key Constraints on video_replies:');
    console.log(fkConstraints.rows);

    // Check RLS on blips table
    const blipsRLS = await client.query(`
      SELECT relrowsecurity, relforcerowsecurity
      FROM pg_class
      WHERE relname = 'blips' AND relnamespace = 'public'::regnamespace;
    `);

    console.log('\nBlips table RLS status:');
    console.log(blipsRLS.rows);

    // Check blips policies
    const blipsPolicies = await client.query(`
      SELECT policyname, cmd, qual, with_check
      FROM pg_policies
      WHERE tablename = 'blips';
    `);

    console.log('\nBlips table policies:');
    console.log(blipsPolicies.rows);

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkConstraints();
