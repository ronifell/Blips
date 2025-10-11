const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  user: 'postgres',
  password: 'MtBU6PRhtd6oENT5',
  database: 'postgres',
  ssl: { rejectUnauthorized: false }
});

async function checkRPCFunction() {
  try {
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('🔍 Checking get_nearby_blips function definition...\n');

    const result = await client.query(`
      SELECT
        p.proname as function_name,
        p.prosecdef as security_definer,
        pg_get_functiondef(p.oid) as function_definition
      FROM pg_proc p
      WHERE p.proname = 'get_nearby_blips';
    `);

    if (result.rows.length === 0) {
      console.log('❌ Function get_nearby_blips does not exist!');
    } else {
      const func = result.rows[0];
      console.log('Function name:', func.function_name);
      console.log('Security definer:', func.security_definer ? 'YES (runs with owner privileges)' : 'NO (runs with caller privileges)');
      console.log('\nFull function definition:');
      console.log('═'.repeat(80));
      console.log(func.function_definition);
      console.log('═'.repeat(80));
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
  } finally {
    await client.end();
  }
}

checkRPCFunction();
