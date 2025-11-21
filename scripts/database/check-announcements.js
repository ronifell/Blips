const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function checkAnnouncements() {
  // Check if there's an announcements table
  const { data: tables, error: tablesError } = await supabase
    .from('information_schema.tables')
    .select('table_name')
    .eq('table_schema', 'public');

  console.log('Tables:', tables ? tables.map(t => t.table_name) : 'Error checking tables');
  
  // Check columns in blips table to see if there's an is_announcement flag
  const { data: columns } = await supabase
    .from('information_schema.columns')
    .select('column_name, data_type')
    .eq('table_name', 'blips');
    
  console.log('\nBlips table columns with "announcement" or "is_":');
  if (columns) {
    columns
      .filter(c => c.column_name.includes('announcement') || c.column_name.startsWith('is_'))
      .forEach(c => console.log(`  ${c.column_name}: ${c.data_type}`));
  }
}

checkAnnouncements();
