const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
// Use service role key for admin access (bypasses RLS)
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceRoleKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  console.log('\nPlease set it with:');
  console.log('export SUPABASE_SERVICE_ROLE_KEY="your-service-role-key"');
  console.log('\nYou can find this key in your Supabase dashboard under Settings > API > service_role key');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function backfillOwnerEngaged() {
  console.log('🔍 Starting backfill of owner_engaged flags...\n');

  try {
    // First, let's see what we have
    const { data: allComments, error: countError } = await supabase
      .from('blip_comments')
      .select('id, parent_comment_id', { count: 'exact' });

    if (countError) {
      console.error('❌ Error counting comments:', countError);
      return;
    }

    console.log(`📊 Total comments in database: ${allComments.length}`);
    const topLevel = allComments.filter(c => !c.parent_comment_id);
    console.log(`📊 Top-level comments: ${topLevel.length}\n`);

    let updated = 0;

    // Get all top-level comments
    for (const comment of topLevel) {
      // Get the blip
      const { data: blip } = await supabase
        .from('blips')
        .select('user_id')
        .eq('id', (await supabase.from('blip_comments').select('blip_id').eq('id', comment.id).single()).data.blip_id)
        .single();

      if (!blip) continue;

      // Check if owner replied
      const { data: ownerReplies } = await supabase
        .from('blip_comments')
        .select('id')
        .eq('parent_comment_id', comment.id)
        .eq('user_id', blip.user_id)
        .limit(1);

      if (ownerReplies && ownerReplies.length > 0) {
        // Mark as owner-engaged
        const { error: updateError } = await supabase
          .from('blip_comments')
          .update({ is_owner_engaged: true })
          .eq('id', comment.id);

        if (updateError) {
          console.error(`❌ Error updating comment ${comment.id}:`, updateError);
        } else {
          console.log(`✅ Marked comment ${comment.id} as owner-engaged`);
          updated++;
        }
      }
    }

    console.log(`\n✨ Done! Updated ${updated} comments\n`);

    // Show sample
    const { data: samples } = await supabase
      .from('blip_comments')
      .select(`
        id,
        content,
        is_owner_engaged,
        user:users!blip_comments_user_id_fkey(username)
      `)
      .eq('is_owner_engaged', true)
      .is('parent_comment_id', null)
      .limit(5);

    if (samples && samples.length > 0) {
      console.log('📋 Sample owner-engaged comments:');
      samples.forEach(c => {
        console.log(`  - ${c.user?.username}: "${c.content.substring(0, 50)}..."`);
      });
    }

  } catch (error) {
    console.error('❌ Error:', error);
  }
}

backfillOwnerEngaged();
