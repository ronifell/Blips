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

async function checkAccountRelationship() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    const kidHeatId = '4d4c2139-aea6-4cd2-a410-b6bb09e33c1a';
    const oxnardId = '9bfa7844-3107-43c4-bb6d-6485fc684f27';

    console.log('🔍 Checking kidheat and oxnard accounts...\n');

    const query = `
      SELECT
        id,
        username,
        email,
        created_at,
        is_admin
      FROM users
      WHERE id IN ($1, $2)
      ORDER BY created_at;
    `;

    const result = await client.query(query, [kidHeatId, oxnardId]);

    console.log('📊 Account Details:\n');
    result.rows.forEach(user => {
      console.log(`Username: ${user.username}`);
      console.log(`ID: ${user.id}`);
      console.log(`Email: ${user.email || 'N/A'}`);
      console.log(`Created: ${user.created_at}`);
      console.log(`Admin: ${user.is_admin}`);
      console.log('---\n');
    });

    // Check if same email
    if (result.rows.length === 2) {
      const email1 = result.rows[0].email;
      const email2 = result.rows[1].email;

      if (email1 && email2 && email1 === email2) {
        console.log('⚠️  WARNING: Both accounts share the same email address!');
        console.log(`   This might be causing login confusion.\n`);
      } else {
        console.log('✅ Accounts have different emails (or one is missing)\n');
      }
    }

    // Check blip counts for both
    console.log('📊 Blip Counts:\n');
    const blipCountQuery = `
      SELECT
        user_id,
        COUNT(*) as blip_count
      FROM blips
      WHERE user_id IN ($1, $2)
      GROUP BY user_id;
    `;

    const blipResult = await client.query(blipCountQuery, [kidHeatId, oxnardId]);

    blipResult.rows.forEach(row => {
      const username = row.user_id === kidHeatId ? 'kidheat' : 'oxnard';
      console.log(`  ${username}: ${row.blip_count} blips`);
    });

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkAccountRelationship();
