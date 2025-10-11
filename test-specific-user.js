const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testSpecificUser() {
  const userId = '4d4c2139-aea6-4cd2-a410-b6bb09e33c1a';

  console.log('🔍 Testing query for user:', userId);
  console.log('This is the exact query that the app is running...\n');

  const startTime = Date.now();

  const { data, error } = await supabase
    .from('users')
    .select('avatar_url')
    .eq('id', userId)
    .single();

  const endTime = Date.now();

  if (error) {
    console.error('❌ Error:', error);
  } else {
    console.log(`✅ Query completed in ${endTime - startTime}ms`);
    console.log('Avatar URL:', data?.avatar_url || 'null');
  }
}

testSpecificUser();
