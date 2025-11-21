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

async function checkKidheatBlips() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    const kidheatId = '4d4c2139-aea6-4cd2-a410-b6bb09e33c1a';

    console.log('🔍 Checking all kidheat blips and their locations...\n');
    const blipsQuery = `
      SELECT id, latitude, longitude, created_at
      FROM blips
      WHERE user_id = $1
      ORDER BY created_at DESC;
    `;
    const blipsResult = await client.query(blipsQuery, [kidheatId]);

    console.log(`📊 Total blips for kidheat: ${blipsResult.rows.length}\n`);

    if (blipsResult.rows.length > 0) {
      console.log('All kidheat blips with locations:');
      blipsResult.rows.forEach((b, i) => {
        console.log(`  ${i+1}. Blip ${b.id}`);
        console.log(`     Location: ${b.latitude}, ${b.longitude}`);
        console.log(`     Created: ${b.created_at}\n`);
      });

      // Calculate distances from current location (if we knew it)
      // For now, let's see the general area
      console.log('\nLocation summary:');
      const avgLat = blipsResult.rows.reduce((sum, b) => sum + b.latitude, 0) / blipsResult.rows.length;
      const avgLng = blipsResult.rows.reduce((sum, b) => sum + b.longitude, 0) / blipsResult.rows.length;
      console.log(`Average location: ${avgLat.toFixed(4)}, ${avgLng.toFixed(4)}`);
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

checkKidheatBlips();
