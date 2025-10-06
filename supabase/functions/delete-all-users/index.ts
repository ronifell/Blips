import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

serve(async (req) => {
  try {
    const supabaseClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false
        }
      }
    )

    // Get all users
    const { data: { users }, error: listError } = await supabaseClient.auth.admin.listUsers()

    if (listError) {
      throw listError
    }

    // Delete each user using admin API
    for (const user of users) {
      const { error: deleteError } = await supabaseClient.auth.admin.deleteUser(user.id)
      if (deleteError) {
        console.error(`Failed to delete user ${user.id}:`, deleteError)
      }
    }

    // Clean up remaining data
    await supabaseClient.from('blip_likes').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabaseClient.from('blip_views').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabaseClient.from('blips').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    await supabaseClient.from('users').delete().neq('id', '00000000-0000-0000-0000-000000000000')

    return new Response(
      JSON.stringify({
        success: true,
        message: `Deleted ${users.length} users and all related data`
      }),
      {
        headers: { 'Content-Type': 'application/json' },
        status: 200
      }
    )
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      {
        headers: { 'Content-Type': 'application/json' },
        status: 400
      }
    )
  }
})
