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

async function checkTotalBlips() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Count total blips
    console.log('🔍 Counting total blips...\n');
    const totalQuery = `SELECT COUNT(*) as total FROM blips;`;
    const totalResult = await client.query(totalQuery);
    console.log(`📊 Total blips in database: ${totalResult.rows[0].total}\n`);

    // Count kidheat's blips
    const kidHeatId = '4d4c2139-aea6-4cd2-a410-b6bb09e33c1a';
    const userQuery = `
      SELECT COUNT(*) as count
      FROM blips
      WHERE user_id = $1;
    `;
    const userResult = await client.query(userQuery, [kidHeatId]);
    console.log(`📊 Kidheat's blips: ${userResult.rows[0].count}\n`);

    // Get the 30 most recent blips to see if kidheat's are included
    const recentQuery = `
      SELECT id, user_id, created_at
      FROM blips
      ORDER BY created_at DESC
      LIMIT 30;
    `;
    const recentResult = await client.query(recentQuery);

    const kidHeatInRecent = recentResult.rows.filter(b => b.user_id === kidHeatId);
    console.log(`📊 Kidheat's blips in the 30 most recent: ${kidHeatInRecent.length}\n`);

    if (kidHeatInRecent.length > 0) {
      console.log('Kidheat\'s blips in the top 30:');
      kidHeatInRecent.forEach(b => console.log(`  - Blip ${b.id} (${b.created_at})`));
    }

    // Get kidheat's most recent blips
    const kidHeatRecentQuery = `
      SELECT id, created_at
      FROM blips
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 5;
    `;
    const kidHeatRecentResult = await client.query(kidHeatRecentQuery, [kidHeatId]);
    console.log('\nKidheat\'s 5 most recent blips:');
    kidHeatRecentResult.rows.forEach(b => console.log(`  - Blip ${b.id} (${b.created_at})`));

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkTotalBlips();
