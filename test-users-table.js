const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testUsersTable() {
  console.log('🔍 Testing users table...\n');

  // Test 1: Try to query the users table
  console.log('1. Attempting to query users table...');
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .limit(1);

  if (error) {
    console.error('❌ Error querying users table:', error);
  } else {
    console.log('✅ Successfully queried users table');
    console.log('Columns available:', Object.keys(data[0] || {}));
    console.log('Has avatar_url?', 'avatar_url' in (data[0] || {}));
  }

  // Test 2: Try to query with specific column
  console.log('\n2. Attempting to query avatar_url specifically...');
  const { data: data2, error: error2 } = await supabase
    .from('users')
    .select('id, username, avatar_url')
    .limit(1);

  if (error2) {
    console.error('❌ Error:', error2);
  } else {
    console.log('✅ Successfully queried avatar_url column');
    console.log('Sample data:', data2);
  }
}

testUsersTable();
