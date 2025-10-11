const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
// This is the service_role key - has admin access
const supabaseServiceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc1OTYwMzAyNywiZXhwIjoyMDc1MTc5MDI3fQ.gxBB4iHN0xWjKP4vQmE9fkZ6iD7uRYxRgqkRh0m6haI';

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function runMigration() {
  console.log('🚀 Applying blip management functions migration...\n');

  // Function 1: update_blip
  const updateBlipSQL = `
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
  `;

  const { error: error1 } = await supabase.rpc('exec_sql', { sql: updateBlipSQL });
  if (error1) {
    console.error('❌ Failed to create update_blip function:', error1.message);
  } else {
    console.log('✅ Created update_blip function');
  }

  // Function 2: delete_blip
  const deleteBlipSQL = `
CREATE OR REPLACE FUNCTION delete_blip(
  p_blip_id UUID,
  p_user_id UUID
)
RETURNS JSON AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM blips WHERE id = p_blip_id AND user_id = p_user_id
  ) THEN
    RAISE EXCEPTION 'Unauthorized: You do not own this blip';
  END IF;

  DELETE FROM blips WHERE id = p_blip_id;

  RETURN json_build_object('success', true, 'deleted_id', p_blip_id);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
  `;

  const { error: error2 } = await supabase.rpc('exec_sql', { sql: deleteBlipSQL });
  if (error2) {
    console.error('❌ Failed to create delete_blip function:', error2.message);
  } else {
    console.log('✅ Created delete_blip function');
  }

  // Function 3: get_scheduled_blips
  const getScheduledBlipsSQL = `
CREATE OR REPLACE FUNCTION get_scheduled_blips(p_user_id UUID)
RETURNS TABLE (
  id UUID,
  video_url TEXT,
  thumbnail_url TEXT,
  scheduled_for TIMESTAMP WITH TIME ZONE,
  is_public BOOLEAN,
  friends_only BOOLEAN,
  latitude DOUBLE PRECISION,
  longitude DOUBLE PRECISION,
  created_at TIMESTAMP WITH TIME ZONE
) AS $$
BEGIN
  RETURN QUERY
  SELECT
    b.id,
    b.video_url,
    b.thumbnail_url,
    b.scheduled_for,
    b.is_public,
    b.friends_only,
    b.latitude,
    b.longitude,
    b.created_at
  FROM blips b
  WHERE b.user_id = p_user_id
    AND b.scheduled_for > NOW()
  ORDER BY b.scheduled_for ASC;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
  `;

  const { error: error3 } = await supabase.rpc('exec_sql', { sql: getScheduledBlipsSQL });
  if (error3) {
    console.error('❌ Failed to create get_scheduled_blips function:', error3.message);
  } else {
    console.log('✅ Created get_scheduled_blips function');
  }

  console.log('\n🎉 Migration complete!');
}

runMigration().catch(console.error);
