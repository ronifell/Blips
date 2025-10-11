const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.gxBB4iHN0xWjKP4vQmE9fkZ6iD7uRYxRgqkRh0m6haI';

const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  db: { schema: 'public' },
  auth: { persistSession: false }
});

async function runMigrations() {
  console.log('🚀 Running migrations...\n');

  // Migration 1: update_blip function
  console.log('Creating update_blip function...');
  const { error: e1 } = await supabase.rpc('query', {
    query: `
CREATE OR REPLACE FUNCTION update_blip(
  p_blip_id UUID,
  p_user_id UUID,
  p_is_public BOOLEAN DEFAULT NULL,
  p_friends_only BOOLEAN DEFAULT NULL,
  p_scheduled_for TIMESTAMP WITH TIME ZONE DEFAULT NULL
)
RETURNS JSON AS $$
DECLARE
  v_result JSON;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM blips WHERE id = p_blip_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You do not own this blip';
  END IF;

  UPDATE blips
  SET
    is_public = COALESCE(p_is_public, is_public),
    friends_only = COALESCE(p_friends_only, friends_only),
    scheduled_for = COALESCE(p_scheduled_for, scheduled_for),
    updated_at = NOW()
  WHERE id = p_blip_id;

  SELECT json_build_object(
    'id', id,
    'is_public', is_public,
    'friends_only', friends_only,
    'scheduled_for', scheduled_for,
    'updated_at', updated_at
  ) INTO v_result
  FROM blips
  WHERE id = p_blip_id;

  RETURN v_result;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
    `
  });

  if (e1) {
    console.log('Trying direct query approach...');
    // Try using from with a raw SQL query
    const { error } = await supabase.from('_migrations').insert({ name: 'test' });
    console.error('Error:', e1);
  } else {
    console.log('✅ update_blip function created');
  }

  console.log('\n✨ Done!');
}

runMigrations().catch(err => {
  console.error('Failed:', err.message);
  process.exit(1);
});
