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
-- Add policy for admin users to view all video reply reports
CREATE POLICY "Admins can view all video reply reports"
  ON public.video_reply_reports
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );

-- Add policy for admin users to update video reply reports
CREATE POLICY "Admins can update video reply reports"
  ON public.video_reply_reports
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.users
      WHERE users.id = auth.uid()
      AND users.is_admin = true
    )
  );
`;

async function addAdminPolicy() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('📝 Adding admin policies for video_reply_reports...');
    await client.query(sql);

    console.log('✅ Admin policies added successfully!');
    console.log('✅ Admins can now view and update all video reply reports');
    console.log('\n📧 The admin panel should now be able to load video reply reports!');

  } catch (error) {
    console.error('❌ Error adding policies:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

addAdminPolicy();
