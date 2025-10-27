const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkRecentAnnouncements() {
  console.log('Checking recent announcements...\n');

  // Get all announcements from last hour
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  const { data: announcements, error } = await supabase
    .from('announcements')
    .select('*')
    .gte('created_at', oneHourAgo)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('❌ Error fetching announcements:', error);
    return;
  }

  console.log(`Found ${announcements?.length || 0} announcements in the last hour:\n`);

  if (announcements && announcements.length > 0) {
    announcements.forEach((a, i) => {
      console.log(`${i + 1}. ID: ${a.id.substring(0, 8)}...`);
      console.log(`   User ID: ${a.user_id.substring(0, 8)}...`);
      console.log(`   Visibility: ${a.visibility}`);
      console.log(`   Location: ${a.latitude}, ${a.longitude}`);
      console.log(`   Video URL: ${a.video_url.substring(0, 50)}...`);
      console.log(`   Created: ${a.created_at}`);
      console.log(`   Expires: ${a.expires_at}`);
      console.log('');
    });
  } else {
    console.log('❌ NO announcements found! The announcement was not saved to the database.');
  }

  // Also check recent blips to see if it was saved there instead
  const { data: recentBlips, error: blipsError } = await supabase
    .from('blips')
    .select('id, user_id, created_at, visibility')
    .gte('created_at', oneHourAgo)
    .order('created_at', { ascending: false })
    .limit(5);

  if (!blipsError && recentBlips && recentBlips.length > 0) {
    console.log(`\nRecent blips (for comparison): ${recentBlips.length} found`);
    recentBlips.forEach((b, i) => {
      console.log(`${i + 1}. Blip ID: ${b.id.substring(0, 8)}... at ${b.created_at}`);
    });
  }
}

checkRecentAnnouncements();
