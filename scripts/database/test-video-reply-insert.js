const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  'https://obtsdsztblemlbvcrcdy.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ'
);

async function testInsert() {
  try {
    // First, get a test blip ID
    const { data: blips } = await supabase
      .from('blips')
      .select('id, user_id')
      .limit(1);

    console.log('Test blip:', blips?.[0]);

    if (!blips || blips.length === 0) {
      console.log('No blips found to test with');
      return;
    }

    // Try to insert a test video reply WITHOUT .select()
    console.log('\n=== Test 1: INSERT without .select() ===');
    const { data: data1, error: error1 } = await supabase
      .from('video_replies')
      .insert({
        blip_id: blips[0].id,
        replied_by: '00000000-0000-0000-0000-000000000000',
        video_url: 'https://test.com/video.mp4',
        thumbnail_url: 'https://test.com/thumb.jpg',
        location_lat: 0,
        location_lon: 0,
        is_read: false
      });

    if (error1) {
      console.log('INSERT without .select() FAILED:');
      console.log('Error:', error1.message);
      console.log('Code:', error1.code);
      console.log('Details:', error1.details);
    } else {
      console.log('INSERT without .select() SUCCEEDED');
      console.log('Data:', data1);
    }

    // Try to insert a test video reply WITH .select()
    console.log('\n=== Test 2: INSERT with .select() ===');
    const { data: data2, error: error2 } = await supabase
      .from('video_replies')
      .insert({
        blip_id: blips[0].id,
        replied_by: '00000000-0000-0000-0000-000000000000',
        video_url: 'https://test.com/video2.mp4',
        thumbnail_url: 'https://test.com/thumb2.jpg',
        location_lat: 0,
        location_lon: 0,
        is_read: false
      })
      .select()
      .single();

    if (error2) {
      console.log('INSERT with .select() FAILED:');
      console.log('Error:', error2.message);
      console.log('Code:', error2.code);
      console.log('Details:', error2.details);
    } else {
      console.log('INSERT with .select() SUCCEEDED');
      console.log('Data:', data2);

      // Clean up
      await supabase.from('video_replies').delete().eq('id', data2.id);
      console.log('Test row deleted');
    }
  } catch (err) {
    console.error('Test error:', err.message);
  }
}

testInsert();
