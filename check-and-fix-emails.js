const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  database: 'postgres',
  user: 'postgres',
  password: 'jefror-vujbib-siknI0',
  ssl: {
    rejectUnauthorized: false
  }
});

async function checkAndFixEmails() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Find all users where email doesn't match between auth.users and public.users
    console.log('🔍 Checking for email mismatches...');
    const checkQuery = `
      SELECT
        au.id,
        au.email as auth_email,
        au.email_confirmed_at,
        pu.email as public_email,
        pu.username
      FROM auth.users au
      LEFT JOIN public.users pu ON au.id = pu.id
      WHERE au.email != pu.email OR pu.email IS NULL
      ORDER BY au.created_at DESC
      LIMIT 20;
    `;

    const result = await client.query(checkQuery);

    if (result.rows.length === 0) {
      console.log('✅ No email mismatches found! All users are in sync.');
      return;
    }

    console.log(`⚠️  Found ${result.rows.length} users with mismatched emails:\n`);

    for (const row of result.rows) {
      console.log(`User: @${row.username || 'unknown'}`);
      console.log(`  - auth.users email: ${row.auth_email}`);
      console.log(`  - public.users email: ${row.public_email || 'NULL'}`);
      console.log(`  - Email confirmed: ${row.email_confirmed_at ? 'Yes' : 'No'}`);
      console.log('');
    }

    // Fix the mismatches by syncing from auth.users to public.users
    console.log('🔧 Fixing email mismatches...');
    const fixQuery = `
      UPDATE public.users pu
      SET email = au.email
      FROM auth.users au
      WHERE pu.id = au.id
        AND (au.email != pu.email OR pu.email IS NULL);
    `;

    const fixResult = await client.query(fixQuery);
    console.log(`✅ Fixed ${fixResult.rowCount} user email(s)\n`);

    // Verify the fix
    console.log('🔍 Verifying fix...');
    const verifyResult = await client.query(checkQuery);

    if (verifyResult.rows.length === 0) {
      console.log('✅ All emails are now in sync!');
    } else {
      console.log(`⚠️  Still ${verifyResult.rows.length} mismatches (these may be users without public.users records)`);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkAndFixEmails();
