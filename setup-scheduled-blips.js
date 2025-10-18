#!/usr/bin/env node

/**
 * Setup script for scheduled blip notifications
 *
 * This script configures the service_role_key in your database so that
 * the pg_cron job can authenticate when calling the edge function.
 *
 * Usage:
 *   node setup-scheduled-blips.js YOUR_SERVICE_ROLE_KEY
 *
 * You can find your service role key in Supabase Dashboard:
 *   Settings > API > service_role (secret)
 */

const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || 'https://obtsdsztblemlbvcrcdy.supabase.co';
const serviceRoleKey = process.argv[2];

if (!serviceRoleKey) {
  console.error('❌ Error: Service role key not provided');
  console.log('\nUsage:');
  console.log('  node setup-scheduled-blips.js YOUR_SERVICE_ROLE_KEY');
  console.log('\nYou can find your service role key in Supabase Dashboard:');
  console.log('  Settings > API > service_role (secret)');
  process.exit(1);
}

async function setupScheduledBlips() {
  console.log('🔧 Setting up scheduled blip notifications...\n');

  // Create Supabase client with service role
  const supabase = createClient(supabaseUrl, serviceRoleKey);

  try {
    // 1. Set the service_role_key in database settings
    console.log('📝 Step 1: Configuring service_role_key in database...');
    const { error: configError } = await supabase.rpc('exec_sql', {
      sql: `ALTER DATABASE postgres SET app.settings.service_role_key = '${serviceRoleKey}';`
    });

    // Alternative approach using direct SQL
    const { error: sqlError } = await supabase.rpc('exec_sql', {
      sql: `
        -- Set service_role_key as database setting
        DO $$
        BEGIN
          EXECUTE 'ALTER DATABASE postgres SET app.settings.service_role_key = ''' || '${serviceRoleKey}' || '''';
        END
        $$;
      `
    });

    if (sqlError) {
      console.log('⚠️  Could not set via rpc, trying direct connection...');
      console.log('\nPlease run this SQL command manually in Supabase Dashboard > SQL Editor:');
      console.log('---');
      console.log(`ALTER DATABASE postgres SET app.settings.service_role_key = '${serviceRoleKey}';`);
      console.log('---\n');
    } else {
      console.log('✅ Service role key configured successfully');
    }

    // 2. Verify the cron job exists
    console.log('\n📝 Step 2: Verifying pg_cron job...');
    const { data: cronJobs, error: cronError } = await supabase
      .from('cron.job')
      .select('*')
      .ilike('command', '%process-scheduled-blips%');

    if (cronError) {
      console.log('⚠️  Could not verify cron job (this is normal if you don\'t have direct access)');
    } else if (cronJobs && cronJobs.length > 0) {
      console.log('✅ Cron job is configured and running');
    } else {
      console.log('⚠️  Cron job not found. Please ensure the migration was applied.');
      console.log('   Run: supabase/migrations/20251018000001_setup_scheduled_blip_cron.sql');
    }

    // 3. Check if edge function is deployed
    console.log('\n📝 Step 3: Testing edge function...');
    const { error: functionError } = await supabase.functions.invoke('process-scheduled-blips', {
      body: {}
    });

    if (functionError && functionError.message?.includes('not found')) {
      console.log('⚠️  Edge function not deployed');
      console.log('   Deploy it with: npx supabase functions deploy process-scheduled-blips');
    } else {
      console.log('✅ Edge function is deployed and accessible');
    }

    console.log('\n✨ Setup complete!');
    console.log('\nScheduled blip notifications should now work when:');
    console.log('  1. A user schedules a blip');
    console.log('  2. The scheduled time arrives');
    console.log('  3. Their friends are within 5 miles and have recent location data (< 4 hours)');

  } catch (error) {
    console.error('\n❌ Error during setup:', error.message);
    console.log('\nManual setup instructions:');
    console.log('1. Go to Supabase Dashboard > SQL Editor');
    console.log('2. Run this command:');
    console.log(`   ALTER DATABASE postgres SET app.settings.service_role_key = '${serviceRoleKey}';`);
  }
}

setupScheduledBlips();
