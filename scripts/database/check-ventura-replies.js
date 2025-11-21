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

async function checkVenturaReplies() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // First find Ventura's user ID
    console.log('🔍 Finding Ventura user...\n');
    const venturaQuery = `
      SELECT id, username FROM users WHERE username ILIKE '%ventura%' LIMIT 5;
    `;
    const venturaResult = await client.query(venturaQuery);

    if (venturaResult.rows.length === 0) {
      console.log('❌ No user found with "ventura" in username');
      return;
    }

    console.log('Found users:');
    venturaResult.rows.forEach(u => console.log(`  - ${u.username} (${u.id})`));

    const venturaId = venturaResult.rows[0].id;
    console.log(`\nUsing: ${venturaResult.rows[0].username}\n`);

    // Find Ventura's most recent blip
    console.log('🔍 Finding Ventura\'s blips...\n');
    const blipQuery = `
      SELECT id, created_at FROM blips
      WHERE user_id = $1
      ORDER BY created_at DESC
      LIMIT 3;
    `;
    const blipResult = await client.query(blipQuery, [venturaId]);

    if (blipResult.rows.length === 0) {
      console.log('❌ Ventura has no blips');
      return;
    }

    console.log(`Found ${blipResult.rows.length} blips from Ventura:`);
    blipResult.rows.forEach(b => console.log(`  - Blip ${b.id} (${b.created_at})`));

    const venturaBlipId = blipResult.rows[0].id;
    console.log(`\nChecking replies to: ${venturaBlipId}\n`);

    // Check how many replies kidheat has sent to this blip
    const kidHeatId = '4d4c2139-aea6-4cd2-a410-b6bb09e33c1a'; // From earlier query

    console.log('🔍 Checking kidheat\'s video replies to this blip...\n');

    const repliesQuery = `
      SELECT
        id,
        created_at,
        (NOW() - created_at) as age
      FROM video_replies
      WHERE blip_id = $1
        AND replied_by = $2
      ORDER BY created_at DESC;
    `;
    const repliesResult = await client.query(repliesQuery, [venturaBlipId, kidHeatId]);

    console.log(`📊 Total replies from kidheat to this blip: ${repliesResult.rows.length}\n`);

    if (repliesResult.rows.length > 0) {
      console.log('Replies:');
      repliesResult.rows.forEach((r, i) => {
        const hoursAgo = Math.floor(r.age.hours || 0);
        const daysAgo = Math.floor(r.age.days || 0);
        const ageStr = daysAgo > 0 ? `${daysAgo}d ${hoursAgo}h ago` : `${hoursAgo}h ago`;
        console.log(`  ${i + 1}. Reply ${r.id} - ${r.created_at} (${ageStr})`);
      });
    } else {
      console.log('✅ No replies sent yet');
    }

    // Check replies in last 24 hours
    const recent24hQuery = `
      SELECT COUNT(*) as count
      FROM video_replies
      WHERE blip_id = $1
        AND replied_by = $2
        AND created_at > NOW() - INTERVAL '24 hours';
    `;
    const recent24hResult = await client.query(recent24hQuery, [venturaBlipId, kidHeatId]);
    const count24h = parseInt(recent24hResult.rows[0].count);

    console.log(`\n📊 Replies in last 24 hours: ${count24h}/2`);

    if (count24h >= 2) {
      console.log('❌ LIMIT REACHED: Cannot send more replies (2 per 24 hours)');
    } else {
      console.log(`✅ Can send ${2 - count24h} more replies`);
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

checkVenturaReplies();
