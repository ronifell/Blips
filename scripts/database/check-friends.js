const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceRoleKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY environment variable not set');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceRoleKey);

async function checkFriends() {
  console.log('🔍 Checking friends data...\n');

  try {
    // First, find Kid Heat's user ID
    const { data: kidHeat, error: userError } = await supabase
      .from('users')
      .select('id, username')
      .eq('username', 'kidheat')
      .single();

    if (userError || !kidHeat) {
      console.error('❌ Could not find Kid Heat user:', userError);
      return;
    }

    console.log(`✅ Found Kid Heat: ${kidHeat.username} (${kidHeat.id})\n`);

    // Check all friend requests involving Kid Heat
    const { data: friendRequests, error: frError } = await supabase
      .from('friend_requests')
      .select(`
        id,
        sender_id,
        receiver_id,
        status,
        created_at,
        sender:users!friend_requests_sender_id_fkey(username),
        receiver:users!friend_requests_receiver_id_fkey(username)
      `)
      .or(`sender_id.eq.${kidHeat.id},receiver_id.eq.${kidHeat.id}`);

    if (frError) {
      console.error('❌ Error fetching friend requests:', frError);
      return;
    }

    console.log(`📊 Total friend requests involving Kid Heat: ${friendRequests?.length || 0}\n`);

    if (friendRequests && friendRequests.length > 0) {
      friendRequests.forEach(fr => {
        console.log(`ID: ${fr.id}`);
        console.log(`  From: ${fr.sender?.username} (${fr.sender_id})`);
        console.log(`  To: ${fr.receiver?.username} (${fr.receiver_id})`);
        console.log(`  Status: ${fr.status}`);
        console.log(`  Created: ${fr.created_at}`);
        console.log('---');
      });

      const acceptedCount = friendRequests.filter(fr => fr.status === 'accepted').length;
      console.log(`\n✅ Accepted friend requests: ${acceptedCount}`);
    }

    // Now test the exact query from the profile page
    console.log('\n🔍 Testing profile page query...');
    const { count: friendsCount, error: countError } = await supabase
      .from('friend_requests')
      .select('*', { count: 'exact', head: true })
      .or(`sender_id.eq.${kidHeat.id},receiver_id.eq.${kidHeat.id}`)
      .eq('status', 'accepted');

    if (countError) {
      console.error('❌ Error with count query:', countError);
    } else {
      console.log(`📊 Profile page query result: ${friendsCount} friends\n`);
    }

  } catch (error) {
    console.error('❌ Error:', error);
  }
}

checkFriends();
