const { Client } = require('pg');

async function checkUserSettings() {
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
    console.log('Connected successfully!\n');

    // Check distribution of allow_personalized_blips_from values
    const distributionQuery = `
      SELECT
        allow_personalized_blips_from,
        COUNT(*) as count
      FROM public.users
      GROUP BY allow_personalized_blips_from
      ORDER BY count DESC;
    `;

    const distributionResult = await client.query(distributionQuery);
    console.log('Distribution of allow_personalized_blips_from values:');
    distributionResult.rows.forEach(row => {
      console.log(`  ${row.allow_personalized_blips_from || 'NULL'}: ${row.count} users`);
    });

    // Get sample of users
    const sampleQuery = `
      SELECT
        id,
        username,
        allow_personalized_blips_from,
        created_at
      FROM public.users
      ORDER BY created_at DESC
      LIMIT 10;
    `;

    const sampleResult = await client.query(sampleQuery);
    console.log('\nSample of most recent users:');
    sampleResult.rows.forEach(row => {
      console.log(`  @${row.username}: ${row.allow_personalized_blips_from || 'NULL'} (created: ${row.created_at.toISOString().split('T')[0]})`);
    });

    // Check total number of users
    const countQuery = `SELECT COUNT(*) FROM public.users;`;
    const countResult = await client.query(countQuery);
    console.log(`\nTotal users: ${countResult.rows[0].count}`);

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\nDatabase connection closed.');
  }
}

checkUserSettings();
