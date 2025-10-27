const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkAnnouncementsTable() {
  console.log('Checking if announcements table exists...\n');

  // Try to query the announcements table
  const { data, error } = await supabase
    .from('announcements')
    .select('*')
    .limit(1);

  if (error) {
    console.log('❌ Announcements table does NOT exist');
    console.log('Error:', error.message);
    console.log('\nThe migration needs to be run!');
  } else {
    console.log('✅ Announcements table EXISTS');
    console.log('Data:', data);
  }
}

checkAnnouncementsTable();
