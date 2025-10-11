import { createClient } from '@supabase/supabase-js';
import * as fs from 'fs';
import * as path from 'path';

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.gxBB4iHN0xWjKP4vQmE9fkZ6iD7uRYxRgqkRh0m6haI';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function runMigration() {
  const migrationPath = path.join(__dirname, '../supabase/migrations/add_blip_management_functions.sql');
  const sql = fs.readFileSync(migrationPath, 'utf-8');

  console.log('Running migration...');

  const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql });

  if (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }

  console.log('Migration completed successfully!');
  console.log(data);
}

runMigration();
