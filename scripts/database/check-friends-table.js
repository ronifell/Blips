const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkFriendsTables() {
  // Check follows table
  const { data: follows, error: followsError } = await supabase
    .from('follows')
    .select('*')
    .limit(1);
    
  console.log('follows table exists:', !followsError);
  
  // Check followers table (deprecated)
  const { data: followers, error: followersError } = await supabase
    .from('followers')
    .select('*')
    .limit(1);
    
  console.log('followers table exists:', !followersError);
}

checkFriendsTables();
