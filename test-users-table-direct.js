import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://obtsdsztblemlbvcrcdy.supabase.co';
const supabaseAnonKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9idHNkc3p0YmxlbWxidmNyY2R5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NTk2MDMwMjcsImV4cCI6MjA3NTE3OTAyN30.j0OJw4QuRRnbGvNj8rQ40OV8gZgGaahSP-I2MB6c8nQ';

const supabase = createClient(supabaseUrl, supabaseAnonKey);

async function testUsersTable() {
  console.log('🧪 Testing direct users table query...\n');

  try {
    // Test 1: Query all users (simple)
    console.log('1️⃣ Querying all users...');
    const startTime1 = Date.now();

    const promise1 = supabase
      .from('users')
      .select('id, username, avatar_url')
      .limit(5);

    // Add timeout
    const timeout1 = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Query timed out after 10s')), 10000)
    );

    const result1 = await Promise.race([promise1, timeout1]);
    const elapsed1 = Date.now() - startTime1;

    if (result1.error) {
      console.log(`❌ Error: ${result1.error.message} (${elapsed1}ms)`);
    } else {
      console.log(`✅ Success: Got ${result1.data?.length || 0} users (${elapsed1}ms)`);
      console.log('   Users:', result1.data?.map(u => u.username));
    }

    // Test 2: Query specific user
    console.log('\n2️⃣ Querying specific user by ID...');
    const testUserId = '14696bf4-6029-46ab-8dcf-c1280380a480';
    const startTime2 = Date.now();

    const promise2 = supabase
      .from('users')
      .select('avatar_url, username')
      .eq('id', testUserId)
      .single();

    const timeout2 = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Query timed out after 10s')), 10000)
    );

    const result2 = await Promise.race([promise2, timeout2]);
    const elapsed2 = Date.now() - startTime2;

    if (result2.error) {
      console.log(`❌ Error: ${result2.error.message} (${elapsed2}ms)`);
    } else {
      console.log(`✅ Success: username=${result2.data?.username}, has_avatar=${!!result2.data?.avatar_url} (${elapsed2}ms)`);
    }

    console.log('\n✅ All tests complete');
    process.exit(0);

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testUsersTable();
