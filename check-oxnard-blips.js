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

async function checkOxnardBlips() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    // Find oxnard user
    const oxnardId = '9bfa7844-3107-43c4-bb6d-6485fc684f27'; // From logs

    console.log('🔍 Checking oxnard blips and their locations...\n');
    const blipsQuery = `
      SELECT id, latitude, longitude, created_at
      FROM blips
      WHERE user_id = $1
      ORDER BY created_at DESC;
    `;
    const blipsResult = await client.query(blipsQuery, [oxnardId]);

    console.log(`📊 Total blips for oxnard: ${blipsResult.rows.length}\n`);

    if (blipsResult.rows.length > 0) {
      console.log('Blips with locations:');
      blipsResult.rows.forEach((b, i) => {
        console.log(`  ${i+1}. Blip ${b.id}`);
        console.log(`     Location: ${b.latitude}, ${b.longitude}`);
        console.log(`     Created: ${b.created_at}\n`);
      });

      // Calculate distance from San Francisco (test location from logs)
      const sfLat = 37.7749;
      const sfLng = -122.4194;

      console.log(`\nDistances from San Francisco (${sfLat}, ${sfLng}):`);
      blipsResult.rows.forEach((b, i) => {
        const R = 6371e3; // Earth radius in meters
        const φ1 = (sfLat * Math.PI) / 180;
        const φ2 = (b.latitude * Math.PI) / 180;
        const Δφ = ((b.latitude - sfLat) * Math.PI) / 180;
        const Δλ = ((b.longitude - sfLng) * Math.PI) / 180;
        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        const distance = R * c;

        console.log(`  ${i+1}. ${Math.round(distance)}m (${Math.round(distance/1000)}km)`);
      });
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

checkOxnardBlips();
