const { Client } = require('pg');

async function verifyDatabaseState() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // 1. Check if RLS is actually disabled on video_replies
    console.log('=== Checking RLS status on video_replies ===');
    const rlsStatus = await client.query(`
      SELECT
        schemaname,
        tablename,
        rowsecurity as rls_enabled
      FROM pg_tables
      WHERE tablename = 'video_replies';
    `);
    console.log('RLS Status:', rlsStatus.rows);

    // 2. Check all policies on video_replies
    console.log('\n=== Checking policies on video_replies ===');
    const policies = await client.query(`
      SELECT
        policyname,
        cmd,
        qual,
        with_check
      FROM pg_policies
      WHERE tablename = 'video_replies';
    `);
    console.log('Policies:', policies.rows);

    // 3. Check RLS on related tables (blips, users)
    console.log('\n=== Checking RLS status on related tables ===');
    const relatedRLS = await client.query(`
      SELECT
        schemaname,
        tablename,
        rowsecurity as rls_enabled
      FROM pg_tables
      WHERE tablename IN ('blips', 'users');
    `);
    console.log('Related tables RLS:', relatedRLS.rows);

    // 4. Check if all auth.users have corresponding public.users records
    console.log('\n=== Checking for orphaned auth users ===');
    const orphanedUsers = await client.query(`
      SELECT
        au.id,
        au.email,
        au.created_at
      FROM auth.users au
      LEFT JOIN public.users pu ON au.id = pu.id
      WHERE pu.id IS NULL;
    `);
    console.log('Orphaned users:', orphanedUsers.rows);

    // 5. Get a real blip and user to test with
    console.log('\n=== Getting test data ===');
    const testBlip = await client.query(`
      SELECT id, user_id FROM blips LIMIT 1;
    `);
    console.log('Test blip:', testBlip.rows);

    const testUser = await client.query(`
      SELECT id, email FROM public.users LIMIT 1;
    `);
    console.log('Test user:', testUser.rows);

    // 6. Try to insert a test video reply as the service role (bypassing RLS)
    if (testBlip.rows.length > 0 && testUser.rows.length > 0) {
      console.log('\n=== Attempting direct INSERT (service role, bypasses RLS) ===');
      try {
        const insertResult = await client.query(`
          INSERT INTO video_replies (blip_id, replied_by, video_url, thumbnail_url, location_lat, location_lon, is_read)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          RETURNING id;
        `, [
          testBlip.rows[0].id,
          testUser.rows[0].id,
          'https://test-direct.com/video.mp4',
          'https://test-direct.com/thumb.jpg',
          0,
          0,
          false
        ]);
        console.log('✅ INSERT succeeded! ID:', insertResult.rows[0].id);

        // Clean up
        await client.query('DELETE FROM video_replies WHERE id = $1', [insertResult.rows[0].id]);
        console.log('✅ Test row deleted');
      } catch (error) {
        console.log('❌ INSERT failed:', error.message);
        console.log('Error code:', error.code);
        console.log('Error detail:', error.detail);
      }
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

verifyDatabaseState();
