const { Client } = require('pg');

async function checkUsers() {
  const client = new Client({
    connectionString: 'postgresql://postgres:jefror-vujbib-siknI0@db.obtsdsztblemlbvcrcdy.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
  });

  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Check for ANY orphaned users
    console.log('=== Checking for orphaned users ===');
    const orphaned = await client.query(`
      SELECT
        au.id,
        au.email,
        au.created_at,
        au.updated_at
      FROM auth.users au
      LEFT JOIN public.users pu ON au.id = pu.id
      WHERE pu.id IS NULL
      ORDER BY au.created_at DESC;
    `);

    if (orphaned.rows.length > 0) {
      console.log(`Found ${orphaned.rows.length} orphaned users:`);
      orphaned.rows.forEach(user => {
        console.log(`  - ${user.email || 'NULL EMAIL'} (${user.id})`);
        console.log(`    Created: ${user.created_at}`);
      });
    } else {
      console.log('✅ No orphaned users found');
    }

    // List all users in public.users
    console.log('\n=== All users in public.users ===');
    const publicUsers = await client.query(`
      SELECT id, email, username, created_at
      FROM public.users
      ORDER BY created_at DESC
      LIMIT 10;
    `);
    console.log(`Total users in public.users: ${publicUsers.rows.length} (showing last 10)`);
    publicUsers.rows.forEach(user => {
      console.log(`  - ${user.email} (${user.username})`);
    });

    // List all users in auth.users
    console.log('\n=== All users in auth.users ===');
    const authUsers = await client.query(`
      SELECT id, email, created_at
      FROM auth.users
      ORDER BY created_at DESC
      LIMIT 10;
    `);
    console.log(`Total users in auth.users: ${authUsers.rows.length} (showing last 10)`);
    authUsers.rows.forEach(user => {
      console.log(`  - ${user.email || 'NULL EMAIL'} (${user.id})`);
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkUsers();
