const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkRLS() {
  console.log('Checking announcements table RLS policies...\n');

  // Try to query the table
  const { data, error, count } = await supabase
    .from('announcements')
    .select('*', { count: 'exact' })
    .limit(5);

  if (error) {
    console.error('❌ Error querying announcements:', error);
  } else {
    console.log('✅ Can query announcements table');
    console.log('Total count:', count);
    console.log('Returned rows:', data ? data.length : 0);
    if (data && data.length > 0) {
      console.log('\nSample data:');
      console.log(JSON.stringify(data[0], null, 2));
    }
  }
}

checkRLS();
