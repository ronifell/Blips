const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.2LTVN17MgIr-eVQOvGv5jvyoRu8GK1q9hTRjqVn11yo'; // service_role key

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function runMigration() {
  console.log('Running admin access migration for announcement_reports...\n');

  const sql = `
    -- Admins can view all reports (for admin dashboard)
    CREATE POLICY "Admins can view all announcement reports"
      ON announcement_reports FOR SELECT
      USING (
        EXISTS (
          SELECT 1 FROM users
          WHERE users.id = auth.uid()
          AND users.is_admin = true
        )
      );
  `;

  try {
    const { data, error } = await supabase.rpc('exec_sql', {
      sql_query: sql
    });

    if (error) {
      console.error('❌ Error running migration:', error);
      console.log('\nTrying alternative approach with direct SQL...');

      // Alternative: use the SQL editor endpoint
      const response = await fetch(`${supabaseUrl}/rest/v1/rpc/exec_sql`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': supabaseServiceKey,
          'Authorization': `Bearer ${supabaseServiceKey}`
        },
        body: JSON.stringify({ sql_query: sql })
      });

      if (!response.ok) {
        console.error('❌ Failed with alternative approach too');
        console.log('\nPlease run this SQL manually in Supabase SQL Editor:');
        console.log(sql);
      } else {
        console.log('✅ Migration completed successfully (alternative method)');
      }
    } else {
      console.log('✅ Migration completed successfully');
    }
  } catch (error) {
    console.error('❌ Error:', error);
    console.log('\nPlease run this SQL manually in Supabase SQL Editor:');
    console.log(sql);
  }
}

runMigration();
