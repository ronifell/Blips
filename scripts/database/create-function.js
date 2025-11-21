const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceRoleKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  console.log('\nAttempting to execute SQL directly via Management API...\n');
  executeSQLDirect();
} else {
  executeWithServiceRole();
}

async function executeWithServiceRole() {
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const sql = fs.readFileSync('supabase/migrations/20251013140000_create_get_friends_count_function.sql', 'utf8');

  console.log('📝 Creating get_friends_count function...\n');

  try {
    // Try to execute via query
    const { data, error } = await supabase.rpc('exec_sql', { query: sql });

    if (error) throw error;

    console.log('✅ Function created successfully!\n');
  } catch (error) {
    console.error('❌ Error:', error.message);
    console.log('\n⚠️  Please execute the SQL manually in Supabase SQL Editor');
  }
}

async function executeSQLDirect() {
  const fetch = require('node-fetch');
  const sql = fs.readFileSync('supabase/migrations/20251013140000_create_get_friends_count_function.sql', 'utf8');

  console.log('📝 Executing SQL via REST API...\n');
  console.log(sql);
  console.log('\n✅ SQL is ready to execute.');
  console.log('\nPlease copy the SQL above and execute it in:');
  console.log('https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql/new');
}

