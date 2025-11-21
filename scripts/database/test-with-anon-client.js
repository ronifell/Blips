const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  'https://obtsdsztblemlbvcrcdy.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ'
);

async function testAnonInsert() {
  try {
    console.log('=== Testing with ANON key (like the app) ===\n');

    // First, let's sign in as a real user to get their auth token
    // Try to get a test user's credentials
    console.log('Step 1: Get test blip and user data...');

    const { data: blips } = await supabase
      .from('blips')
      .select('id, user_id')
      .limit(1);

    console.log('Test blip:', blips?.[0]);

    if (!blips || blips.length === 0) {
      console.log('No blips found');
      return;
    }

    // Get a user
    const { data: users } = await supabase
      .from('users')
      .select('id, email')
      .limit(1);

    console.log('Test user:', users?.[0]);

    if (!users || users.length === 0) {
      console.log('No users found');
      return;
    }

    // Try to insert WITHOUT being authenticated (this should fail with FK error if there's an issue)
    console.log('\n=== Test 1: INSERT as unauthenticated user ===');
    const { data: data1, error: error1 } = await supabase
      .from('video_replies')
      .insert({
        blip_id: blips[0].id,
        replied_by: users[0].id,
        video_url: 'https://test-anon.com/video.mp4',
        thumbnail_url: 'https://test-anon.com/thumb.jpg',
        location_lat: 0,
        location_lon: 0,
        is_read: false
      })
      .select()
      .single();

    if (error1) {
      console.log('❌ INSERT FAILED:');
      console.log('Error message:', error1.message);
      console.log('Error code:', error1.code);
      console.log('Error details:', error1.details);
      console.log('Error hint:', error1.hint);
    } else {
      console.log('✅ INSERT SUCCEEDED!');
      console.log('Data:', data1);

      // Clean up
      await supabase.from('video_replies').delete().eq('id', data1.id);
      console.log('Test row deleted');
    }

    // Now let's try signing in as a specific user
    // We'll use one of the test accounts
    console.log('\n=== Test 2: Try signing in and then inserting ===');

    // Let's try to use the service role to create a session token for testing
    // Actually, we can't do that with anon key. Instead, let's test if the issue is with
    // the Supabase client's error handling

    console.log('\nAttempting to understand the error better...');

    // Create another test with explicit error logging
    const { error: error2 } = await supabase
      .from('video_replies')
      .insert({
        blip_id: blips[0].id,
        replied_by: users[0].id,
        video_url: 'https://test-anon-2.com/video.mp4',
        thumbnail_url: 'https://test-anon-2.com/thumb.jpg',
        location_lat: 0,
        location_lon: 0,
        is_read: false
      });

    if (error2) {
      console.log('\n=== Detailed Error Analysis ===');
      console.log('Error object:', JSON.stringify(error2, null, 2));
      console.log('\nDoes error mention RLS?', error2.message.includes('row level security'));
      console.log('Does error mention FK?', error2.message.includes('foreign key'));
      console.log('Does error mention constraint?', error2.message.includes('constraint'));
    }

  } catch (err) {
    console.error('Uncaught error:', err.message);
    console.error('Stack:', err.stack);
  }
}

testAnonInsert();
