const { Client } = require('pg');

const client = new Client({
  host: 'db.obtsdsztblemlbvcrcdy.supabase.co',
  port: 5432,
  database: 'postgres',
  user: 'postgres',
  password: 'jefror-vujbib-siknI0',
  ssl: {
    rejectUnauthorized: false
  }
});

async function checkCascade() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('🔍 Checking foreign key constraints and CASCADE behavior...\n');

    const query = `
      SELECT
        tc.constraint_name,
        tc.table_name,
        kcu.column_name,
        ccu.table_name AS foreign_table_name,
        ccu.column_name AS foreign_column_name,
        rc.delete_rule,
        rc.update_rule
      FROM information_schema.table_constraints AS tc
      JOIN information_schema.key_column_usage AS kcu
        ON tc.constraint_name = kcu.constraint_name
        AND tc.table_schema = kcu.table_schema
      JOIN information_schema.constraint_column_usage AS ccu
        ON ccu.constraint_name = tc.constraint_name
        AND ccu.table_schema = tc.table_schema
      JOIN information_schema.referential_constraints AS rc
        ON tc.constraint_name = rc.constraint_name
      WHERE tc.constraint_type = 'FOREIGN KEY'
        AND tc.table_name = 'video_reply_reports'
        AND tc.table_schema = 'public';
    `;

    const result = await client.query(query);

    console.log(`📊 Found ${result.rows.length} foreign keys:\n`);

    for (const row of result.rows) {
      console.log(`Foreign Key: ${row.constraint_name}`);
      console.log(`  Column: ${row.column_name}`);
      console.log(`  References: ${row.foreign_table_name}.${row.foreign_column_name}`);
      console.log(`  ON DELETE: ${row.delete_rule}`);
      console.log(`  ON UPDATE: ${row.update_rule}`);
      console.log('');
    }

    if (result.rows.some(r => r.delete_rule === 'CASCADE')) {
      console.log('⚠️  WARNING: CASCADE DELETE detected!');
      console.log('This means deleting a video reply will also delete all associated reports!');
    } else {
      console.log('✅ No CASCADE DELETE found - reports should remain after video reply deletion');
    }

  } catch (error) {
    console.error('❌ Error:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

checkCascade();
