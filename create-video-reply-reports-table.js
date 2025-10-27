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
-- Create video_reply_reports table
CREATE TABLE IF NOT EXISTS public.video_reply_reports (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  reply_id UUID NOT NULL REFERENCES public.video_replies(id) ON DELETE CASCADE,
  reported_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  additional_details TEXT,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed', 'actioned')),
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMP WITH TIME ZONE,
  admin_notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create indexes for better query performance
CREATE INDEX IF NOT EXISTS idx_video_reply_reports_reply_id ON public.video_reply_reports(reply_id);
CREATE INDEX IF NOT EXISTS idx_video_reply_reports_reported_by ON public.video_reply_reports(reported_by);
CREATE INDEX IF NOT EXISTS idx_video_reply_reports_status ON public.video_reply_reports(status);
CREATE INDEX IF NOT EXISTS idx_video_reply_reports_created_at ON public.video_reply_reports(created_at DESC);

-- Enable RLS
ALTER TABLE public.video_reply_reports ENABLE ROW LEVEL SECURITY;

-- Policy: Users can create reports
CREATE POLICY "Users can create video reply reports"
  ON public.video_reply_reports
  FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = reported_by);

-- Policy: Users can view their own reports
CREATE POLICY "Users can view their own reports"
  ON public.video_reply_reports
  FOR SELECT
  TO authenticated
  USING (auth.uid() = reported_by);

-- Policy: Service role can do everything (for admin panel)
CREATE POLICY "Service role full access to video reply reports"
  ON public.video_reply_reports
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- Add updated_at trigger
CREATE OR REPLACE FUNCTION update_video_reply_reports_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER update_video_reply_reports_updated_at
  BEFORE UPDATE ON public.video_reply_reports
  FOR EACH ROW
  EXECUTE FUNCTION update_video_reply_reports_updated_at();

-- Grant permissions
GRANT SELECT, INSERT ON public.video_reply_reports TO authenticated;
GRANT ALL ON public.video_reply_reports TO service_role;
`;

async function createTable() {
  try {
    console.log('🔌 Connecting to database...');
    await client.connect();
    console.log('✅ Connected to database\n');

    console.log('📝 Creating video_reply_reports table...');
    await client.query(sql);

    console.log('✅ video_reply_reports table created successfully!');
    console.log('✅ RLS policies configured');
    console.log('✅ Indexes created');
    console.log('\n📧 Video reply reporting should now work in the mobile app!');

  } catch (error) {
    console.error('❌ Error creating table:', error.message);
    console.error('Full error:', error);
    process.exit(1);
  } finally {
    await client.end();
    console.log('\n🔌 Database connection closed');
  }
}

createTable();
