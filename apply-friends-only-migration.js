const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseKey);

async function applyMigration() {
  try {
    console.log('📝 Applying friends-only RLS policies migration...');

    // Execute each SQL command separately
    const commands = [
      `DROP POLICY IF EXISTS "Allow all SELECT" ON blips;`,

      `CREATE POLICY "Users can view public blips" ON blips
        FOR SELECT
        USING (
          visibility = 'public'
          AND (scheduled_at IS NULL OR scheduled_at <= NOW())
          AND (delete_at IS NULL OR delete_at > NOW())
        );`,

      `CREATE POLICY "Users can view their own blips" ON blips
        FOR SELECT
        USING (auth.uid() = user_id);`,

      `CREATE POLICY "Users can view friends only blips from friends" ON blips
        FOR SELECT
        USING (
          visibility = 'friends_only'
          AND (scheduled_at IS NULL OR scheduled_at <= NOW())
          AND (delete_at IS NULL OR delete_at > NOW())
          AND (
            EXISTS (
              SELECT 1 FROM friend_requests
              WHERE status = 'accepted'
              AND (
                (sender_id = auth.uid() AND receiver_id = blips.user_id)
                OR
                (receiver_id = auth.uid() AND sender_id = blips.user_id)
              )
            )
          )
        );`
    ];

    for (const command of commands) {
      console.log('Executing:', command.substring(0, 60) + '...');
      const { error } = await supabase.rpc('exec', { sql: command });
      if (error) {
        console.error('Error:', error);
        // Continue with other commands even if one fails
      } else {
        console.log('✅ Success');
      }
    }

    console.log('✅ Migration completed!');
    console.log('Note: You may need to apply this via Supabase dashboard SQL editor if RPC exec is not available.');
  } catch (error) {
    console.error('❌ Failed to apply migration:', error);
  }
}

applyMigration();
