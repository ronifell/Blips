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

const sql = `
-- First, drop the existing foreign key constraint with CASCADE
ALTER TABLE public.video_reply_reports
  DROP CONSTRAINT IF EXISTS video_reply_reports_reply_id_fkey;

-- Recreate the foreign key without CASCADE DELETE
-- This way, reports will remain even if the video reply is deleted
ALTER TABLE public.video_reply_reports
  ADD CONSTRAINT video_reply_reports_reply_id_fkey
  FOREIGN KEY (reply_id)
  REFERENCES public.video_replies(id)
  ON DELETE SET NULL;
`;

async function fixCascade() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('📝 Fixing CASCADE DELETE constraint on video_reply_reports...');
    console.log('This will change the foreign key from ON DELETE CASCADE to ON DELETE SET NULL\n');

    await client.query(sql);

    console.log('✅ Constraint fixed successfully!');
    console.log('✅ Now when a video reply is deleted, reports will remain (reply_id will be set to NULL)');
    console.log('\n📧 The admin panel should now keep all reports even after deleting video replies!');

  } catch (error) {
    console.error('❌ Error fixing constraint:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

fixCascade();
