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

async function checkKidheatBlipVisibility() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    const kidheatId = '4d4c2139-aea6-4cd2-a410-b6bb09e33c1a';

    console.log('🔍 Checking kidheat blips with visibility and schedule info...\n');
    const blipsQuery = `
      SELECT
        id,
        latitude,
        longitude,
        created_at,
        visibility,
        is_public,
        scheduled_at,
        CASE
          WHEN scheduled_at IS NULL THEN 'NOT SCHEDULED'
          WHEN scheduled_at <= NOW() THEN 'PUBLISHED'
          ELSE 'FUTURE SCHEDULED'
        END as schedule_status
      FROM blips
      WHERE user_id = $1
      ORDER BY created_at DESC;
    `;
    const blipsResult = await client.query(blipsQuery, [kidheatId]);

    console.log(`📊 Total blips for kidheat: ${blipsResult.rows.length}\n`);

    console.log('Blip visibility breakdown:\n');
    blipsResult.rows.forEach((b, i) => {
      console.log(`${i+1}. Blip ${b.id.substring(0, 8)}...`);
      console.log(`   Visibility: ${b.visibility}`);
      console.log(`   Is Public: ${b.is_public}`);
      console.log(`   Schedule Status: ${b.schedule_status}`);
      if (b.scheduled_at) {
        console.log(`   Scheduled At: ${b.scheduled_at}`);
      }
      console.log('');
    });

    // Count by visibility
    const visibilityCounts = {};
    const scheduleCounts = {};
    blipsResult.rows.forEach(b => {
      visibilityCounts[b.visibility] = (visibilityCounts[b.visibility] || 0) + 1;
      scheduleCounts[b.schedule_status] = (scheduleCounts[b.schedule_status] || 0) + 1;
    });

    console.log('\n📊 Summary:');
    console.log('Visibility counts:', visibilityCounts);
    console.log('Schedule counts:', scheduleCounts);
    console.log('Public blips:', blipsResult.rows.filter(b => b.is_public).length);
    console.log('Private blips:', blipsResult.rows.filter(b => !b.is_public).length);

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkKidheatBlipVisibility();
