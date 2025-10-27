const { Client } = require('pg');

async function updateExistingUsers() {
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

  try {
    console.log('Connecting to database...');
    await client.connect();
    console.log('Connected successfully!');

    // First, check how many users have NULL values
    const countQuery = `
      SELECT COUNT(*)
      FROM public.users
      WHERE allow_personalized_blips_from IS NULL;
    `;

    const countResult = await client.query(countQuery);
    console.log(`\nFound ${countResult.rows[0].count} users with NULL allow_personalized_blips_from`);

    if (countResult.rows[0].count > 0) {
      // Update all users with NULL values to 'friends_only'
      const updateQuery = `
        UPDATE public.users
        SET allow_personalized_blips_from = 'friends_only'
        WHERE allow_personalized_blips_from IS NULL;
      `;

      console.log('\nRunning UPDATE statement...');
      const updateResult = await client.query(updateQuery);
      console.log(`✅ Updated ${updateResult.rowCount} users to have allow_personalized_blips_from = 'friends_only'`);

      // Verify the update
      const verifyQuery = `
        SELECT COUNT(*)
        FROM public.users
        WHERE allow_personalized_blips_from IS NULL;
      `;

      const verifyResult = await client.query(verifyQuery);
      console.log(`\n✅ Verification: ${verifyResult.rows[0].count} users still have NULL values (should be 0)`);

      // Show sample of updated users
      const sampleQuery = `
        SELECT id, username, allow_personalized_blips_from
        FROM public.users
        LIMIT 5;
      `;

      const sampleResult = await client.query(sampleQuery);
      console.log('\nSample of users after update:');
      sampleResult.rows.forEach(row => {
        console.log(`  - ${row.username}: ${row.allow_personalized_blips_from}`);
      });
    } else {
      console.log('✅ No users need updating - all users already have a value set!');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDatabase connection closed.');
  }
}

updateExistingUsers();
