const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceRoleKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  console.log('\nPlease set it with:');
  console.log('export SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"');
  console.log('\nYou can find this key in your Supabase dashboard under Settings > API > service_role key');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false
  }
});

async function runSQL() {
  const sqlFile = process.argv[2];

  if (!sqlFile) {
    console.error('❌ No SQL file specified');
    console.log('\nUsage: node run-sql.js <sql-file>');
    process.exit(1);
  }

  const sqlPath = path.resolve(sqlFile);

  if (!fs.existsSync(sqlPath)) {
    console.error(`❌ SQL file not found: ${sqlPath}`);
    process.exit(1);
  }

  console.log(`📄 Reading SQL from: ${sqlPath}\n`);
  const sql = fs.readFileSync(sqlPath, 'utf8');

  console.log('🔄 Executing SQL...\n');

  try {
    // Execute the SQL using the PostgreSQL connection
    // Note: Supabase JS client doesn't support raw SQL execution directly
    // We need to use rpc or execute via REST API

    const { data, error } = await supabase.rpc('exec_sql', { sql_query: sql }).catch(async (err) => {
      // If exec_sql doesn't exist, try alternative approach
      // Split by semicolons and execute statements individually
      const statements = sql.split(';').filter(s => s.trim().length > 0);

      console.log(`📝 Executing ${statements.length} SQL statements...\n`);

      for (let i = 0; i < statements.length; i++) {
        const statement = statements[i].trim();
        if (!statement) continue;

        console.log(`[${i + 1}/${statements.length}] Executing statement...`);

        // For CREATE FUNCTION, we need to use the Supabase Management API or direct PostgreSQL connection
        // Since we can't execute arbitrary SQL via the JS client, we'll need to inform the user
        console.log('⚠️  Cannot execute SQL directly via Supabase JS client');
        console.log('\nPlease execute the SQL manually in one of these ways:');
        console.log('1. Copy the SQL from the file and paste it into the Supabase SQL Editor:');
        console.log(`   https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql/new`);
        console.log('\n2. Use psql with the connection string from your Supabase dashboard');
        console.log('\nThe SQL has been saved to:', sqlPath);
        return { error: new Error('Manual execution required') };
      }

      return { data: null, error: null };
    });

    if (error) {
      if (error.message === 'Manual execution required') {
        process.exit(0);
      }
      console.error('❌ Error executing SQL:', error);
      process.exit(1);
    }

    console.log('✅ SQL executed successfully!\n');
    if (data) {
      console.log('Result:', data);
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.log('\n⚠️  Please execute the SQL manually in the Supabase SQL Editor:');
    console.log(`https://supabase.com/dashboard/project/obtsdsztblemlbvcrcdy/sql/new`);
    console.log('\nOr use the Supabase CLI:');
    console.log(`npx supabase db execute -f "${sqlFile}"`);
    process.exit(1);
  }
}

runSQL();
