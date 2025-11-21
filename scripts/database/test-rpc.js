const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function testRPC() {
  try {
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('🔧 Testing get_nearby_blips RPC function...');
    console.log('  Parameters: lat=37.785834, lng=-122.406417, radius=10000\n');

    const result = await client.query(`
      SELECT * FROM get_nearby_blips(
        user_lat := 37.785834,
        user_lng := -122.406417,
        radius_meters := 10000
      );
    `);

    console.log(`📊 RPC returned ${result.rows.length} blips\n`);

    if (result.rows.length > 0) {
      console.log('First blip:');
      console.log(JSON.stringify(result.rows[0], null, 2));
    } else {
      console.log('⚠️  No blips returned!');

      console.log('\n📋 Checking if function exists:');
      const funcCheck = await client.query(`
        SELECT proname, proargnames, prosrc
        FROM pg_proc
        WHERE proname = 'get_nearby_blips';
      `);

      if (funcCheck.rows.length === 0) {
        console.log('  ❌ Function get_nearby_blips does NOT exist!');
      } else {
        console.log('  ✅ Function exists');
        console.log('  Arguments:', funcCheck.rows[0].proargnames);
      }
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
  } finally {
    await client.end();
  }
}

testRPC();
