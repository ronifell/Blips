import { supabase } from './lib/supabase';
import * as fs from 'fs';

async function applyMigration() {
  try {
    // Read the migration file
    const migrationSQL = fs.readFileSync('./supabase/migrations/restore_friends_only_policies.sql', 'utf-8');

    console.log('📝 Applying friends-only RLS policies migration...');
    console.log('SQL:', migrationSQL);

    // Execute the migration
    const { error } = await supabase.rpc('exec_sql', { sql: migrationSQL });

    if (error) {
      console.error('❌ Error applying migration:', error);
      throw error;
    }

    console.log('✅ Migration applied successfully!');
    console.log('Friends-only visibility is now properly enforced.');
  } catch (error) {
    console.error('❌ Failed to apply migration:', error);
    throw error;
  }
}

applyMigration();
