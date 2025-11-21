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

async function checkUser() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('🔍 Checking kidheat user account...\n');

    const query = `
      SELECT
        id,
        username,
        is_admin,
        email
      FROM users
      WHERE username = 'kidheat'
      LIMIT 1;
    `;

    const result = await client.query(query);

    if (result.rows.length > 0) {
      console.log('📊 User found:');
      console.log(JSON.stringify(result.rows[0], null, 2));
    } else {
      console.log('❌ User "kidheat" not found');
    }

    // Also check if there are any blips from this user
    console.log('\n🔍 Checking blips from kidheat...\n');

    const blipsQuery = `
      SELECT
        id,
        user_id,
        created_at
      FROM blips
      WHERE user_id = (SELECT id FROM users WHERE username = 'kidheat')
      ORDER BY created_at DESC
      LIMIT 5;
    `;

    const blipsResult = await client.query(blipsQuery);

    console.log(`Found ${blipsResult.rows.length} blips from kidheat`);
    if (blipsResult.rows.length > 0) {
      console.log('Most recent blips:');
      for (const blip of blipsResult.rows) {
        console.log(`  - Blip ID: ${blip.id}, Created: ${blip.created_at}`);
      }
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

checkUser();
