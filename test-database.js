const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function testDatabase() {
  console.log('🔍 Testing Supabase connection...\n');

  // Test 1: Check users table
  console.log('1️⃣ Checking users table...');
  const { data: users, error: usersError } = await supabase
    .from('users')
    .select('id, username, display_name, avatar_url')
    .limit(5);

  if (usersError) {
    console.error('❌ Users error:', usersError);
  } else {
    console.log('✅ Users found:', users?.length || 0);
    console.log('Users:', JSON.stringify(users, null, 2));
  }

  // Test 2: Check blips table
  console.log('\n2️⃣ Checking blips table...');
  const { data: blips, error: blipsError } = await supabase
    .from('blips')
    .select('id, user_id, video_url, latitude, longitude')
    .limit(5);

  if (blipsError) {
    console.error('❌ Blips error:', blipsError);
  } else {
    console.log('✅ Blips found:', blips?.length || 0);
    console.log('Blips:', JSON.stringify(blips, null, 2));
  }

  // Test 3: Check get_nearby_blips function (using actual blip location)
  console.log('\n3️⃣ Testing get_nearby_blips function...');
  const { data: nearbyBlips, error: rpcError } = await supabase
    .rpc('get_nearby_blips', {
      user_lat: 34.1724,
      user_lng: -118.9825,
      radius_meters: 10000
    });

  if (rpcError) {
    console.error('❌ RPC error:', rpcError);
  } else {
    console.log('✅ Nearby blips found:', nearbyBlips?.length || 0);
    console.log('Nearby blips:', JSON.stringify(nearbyBlips, null, 2));
  }

  // Test 4: Check auth state
  console.log('\n4️⃣ Checking auth state...');
  const { data: { user }, error: authError } = await supabase.auth.getUser();

  if (authError) {
    console.error('❌ Auth error:', authError);
  } else if (user) {
    console.log('✅ Authenticated user:', user.id, user.email);
  } else {
    console.log('⚠️ No authenticated user (expected with anon key)');
  }

  console.log('\n✅ Database test complete!');
}

testDatabase().catch(console.error);
