const fetch = require('node-fetch');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const anonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

async function testQuery() {
  const now = new Date().toISOString();
  const url = `${supabaseUrl}/rest/v1/blips?select=id,user_id,visibility,is_personalized,created_at&visibility=eq.public&is_personalized=eq.false&or=(scheduled_at.is.null,scheduled_at.lte.${now})&order=created_at.desc&limit=10`;

  console.log('Testing query:', url.substring(0, 150) + '...');
  
  const response = await fetch(url, {
    method: 'GET',
    headers: {
      'apikey': anonKey,
      'Authorization': `Bearer ${anonKey}`,
      'Content-Type': 'application/json',
    },
  });

  const data = await response.json();
  
  console.log('\nResults from API query (should only be public + non-personalized):');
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
