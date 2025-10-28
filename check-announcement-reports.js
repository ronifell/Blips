const { Client } = require('pg');

const connectionString = 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres';

async function checkTable() {
  const client = new Client({ connectionString });

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('✅ Connected!\n');

    // Check columns
    console.log('1. Checking announcement_reports columns:');
    const columnsResult = await client.query(`
      SELECT column_name, data_type, is_nullable, column_default
      FROM information_schema.columns
      WHERE table_name = 'announcement_reports'
      ORDER BY ordinal_position;
    `);
    console.table(columnsResult.rows);

    // Check RLS policies
    console.log('\n2. Checking RLS policies on announcement_reports:');
    const policiesResult = await client.query(`
      SELECT
        polname as policy_name,
        polcmd as command,
        CASE
          WHEN polcmd = 'r' THEN 'SELECT'
          WHEN polcmd = 'a' THEN 'INSERT'
          WHEN polcmd = 'w' THEN 'UPDATE'
          WHEN polcmd = 'd' THEN 'DELETE'
          WHEN polcmd = '*' THEN 'ALL'
        END as command_type,
        polpermissive as permissive,
        pg_get_expr(polqual, polrelid) as using_expression,
        pg_get_expr(polwithcheck, polrelid) as with_check_expression
      FROM pg_policy
      WHERE polrelid = 'announcement_reports'::regclass;
    `);
    console.table(policiesResult.rows);

    // Check if RLS is enabled
    console.log('\n3. Checking if RLS is enabled:');
    const rlsResult = await client.query(`
      SELECT relname, relrowsecurity
      FROM pg_class
      WHERE relname = 'announcement_reports';
    `);
    console.log('RLS enabled:', rlsResult.rows[0]?.relrowsecurity);

    // Try to insert a test record (will rollback)
    console.log('\n4. Testing insert (will rollback)...');
    try {
      await client.query('BEGIN');
      const insertResult = await client.query(`
        INSERT INTO announcement_reports (
          announcement_id,
          reporter_id,
          reason,
          details
        )
        VALUES (
          '00000000-0000-0000-0000-000000000000'::uuid,
          '00000000-0000-0000-0000-000000000000'::uuid,
          'test',
          'test details'
        )
        RETURNING *;
      `);
      console.log('✅ Insert would succeed (columns are correct)');
      await client.query('ROLLBACK');
    } catch (error) {
      await client.query('ROLLBACK');
      console.log('❌ Insert failed:', error.message);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
    console.log('\nDisconnected from database');
  }
}

checkTable();
