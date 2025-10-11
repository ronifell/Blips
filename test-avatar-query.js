import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testAvatarQuery() {
  console.log('🧪 Testing avatar query like ClusterMarker does...\n');

  try {
    // First, let's get some blips to find user IDs
    console.log('1️⃣ Getting nearby blips...');
    const { data: blipsData, error: blipsError } = await supabase.rpc('get_nearby_blips', {
      user_lat: 37.7749,
      user_lng: -122.4194,
      radius_meters: 10000,
    });

    if (blipsError) {
      console.error('❌ Error fetching blips:', blipsError);
      return;
    }

    console.log(`✅ Got ${blipsData?.length || 0} blips`);

    if (!blipsData || blipsData.length === 0) {
      console.log('No blips to test with');
      return;
    }

    // Get unique user IDs (like ClusterMarker does)
    const uniqueUserIds = [...new Set(blipsData.map(b => b.user_id))].slice(0, 4);
    console.log(`\n2️⃣ Testing avatar queries for ${uniqueUserIds.length} unique users...`);

    // Test the exact query ClusterMarker uses
    for (const userId of uniqueUserIds) {
      console.log(`\n   Testing user ${userId}...`);
      const startTime = Date.now();

      try {
        const { data, error } = await supabase
          .from('users')
          .select('avatar_url, username')
          .eq('id', userId)
          .single();

        const elapsed = Date.now() - startTime;

        if (error) {
          console.log(`   ❌ Error: ${error.message} (${elapsed}ms)`);
        } else {
          console.log(`   ✅ Success: username=${data?.username}, has_avatar=${!!data?.avatar_url} (${elapsed}ms)`);
        }
      } catch (err) {
        const elapsed = Date.now() - startTime;
        console.log(`   ❌ Exception: ${err.message} (${elapsed}ms)`);
      }
    }

    console.log('\n✅ Test complete');

  } catch (error) {
    console.error('❌ Test failed:', error);
  }
}

testAvatarQuery();
