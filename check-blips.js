const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkBlips() {
  const { data, error } = await supabase
    .from('blips')
    .select('id, user_id, visibility, is_personalized, is_public, friends_only, created_at')
    .order('created_at', { ascending: false })
    .limit(20);

  if (error) {
    console.error('Error:', error);
    return;
  }

  console.log('Recent blips:');
  console.table(data.map(b => ({
    id: b.id.substring(0, 8),
    user_id: b.user_id.substring(0, 8),
    visibility: b.visibility,
    is_personalized: b.is_personalized,
    is_public: b.is_public,
    friends_only: b.friends_only,
    created_at: b.created_at
  })));
}

checkBlips();
