const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function testQuery() {
  // Test the exact query that getNearbyAnnouncements uses
  const { data, error } = await supabase
    .from('blips')
    .select('id, user_id, visibility, is_personalized, created_at')
    .eq('visibility', 'public')
    .eq('is_personalized', false)
    .order('created_at', { ascending: false })
    .limit(10);

  if (error) {
    console.error('Error:', error);
    return;
  }

  console.log('Results from filtered query (should only be public + non-personalized):');
  console.table(data.map(b => ({
    id: b.id.substring(0, 8),
    user_id: b.user_id.substring(0, 8),
    visibility: b.visibility,
    is_personalized: b.is_personalized,
    created_at: b.created_at
  })));
  
  // Check for any that shouldn't be there
  const bad = data.filter(b => b.visibility !== 'public' || b.is_personalized === true);
  if (bad.length > 0) {
    console.log('\n❌ ERROR: Found blips that should be filtered out:');
    console.table(bad);
  } else {
    console.log('\n✅ All blips are correctly filtered (public + non-personalized)');
  }
}

testQuery();
