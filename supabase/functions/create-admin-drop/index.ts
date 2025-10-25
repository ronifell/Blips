// Supabase Edge Function to create admin drops and send notifications to nearby users

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts'
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

/**
 * Calculate distance between two coordinates using Haversine formula
 * Returns distance in miles
 */
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 3958.8; // Earth's radius in miles
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in miles
}

/**
 * Send push notification via Expo Push API
 */
async function sendPushNotification(
  pushToken: string,
  title: string,
  body: string,
  data: any
): Promise<void> {
  try {
    const message = {
      to: pushToken,
      sound: 'default',
      title,
      body,
      data,
    };

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });

    console.log('✅ Push notification sent');
  } catch (error) {
    console.error('❌ Error sending push notification:', error);
  }
}

/**
 * Send notifications to ALL users nearby when an admin drop is created
 */
async function notifyNearbyUsersOfAdminDrop(
  supabase: any,
  dropId: string,
  dropLat: number,
  dropLon: number,
  notificationRadiusMiles: number,
  notificationMessage: string
): Promise<number> {
  try {
    // Get all users' last known locations (only recent ones - within last 4 hours)
    const fourHoursAgo = new Date();
    fourHoursAgo.setHours(fourHoursAgo.getHours() - 4);

    const { data: userLocations } = await supabase
      .from('users')
      .select('id, username, last_known_lat, last_known_lon, last_location_update, push_token')
      .not('last_known_lat', 'is', null)
      .not('last_known_lon', 'is', null)
      .gte('last_location_update', fourHoursAgo.toISOString());

    if (!userLocations || userLocations.length === 0) {
      console.log('No users with recent location data');
      return 0;
    }

    console.log(`📍 Drop location: [${dropLat}, ${dropLon}], Radius: ${notificationRadiusMiles} miles`);
    console.log(`👥 Checking ${userLocations.length} users with recent location data:`);

    // Find users within the specified radius and send notifications
    let notificationsSent = 0;
    const notificationDetails: any[] = [];

    for (const user of userLocations) {
      if (!user.push_token) {
        console.log(`  ⏭️  ${user.username || user.id}: No push token`);
        continue;
      }

      const distance = calculateDistance(
        dropLat,
        dropLon,
        user.last_known_lat!,
        user.last_known_lon!
      );

      const userInfo = `${user.username || user.id} at [${user.last_known_lat}, ${user.last_known_lon}]`;
      const isWithinRadius = distance <= notificationRadiusMiles;

      console.log(`  ${isWithinRadius ? '✅' : '❌'} ${userInfo}: ${distance.toFixed(2)} miles ${isWithinRadius ? '(SENT)' : '(TOO FAR)'}`);

      if (isWithinRadius) {
        await sendPushNotification(
          user.push_token,
          '🎁 New Drop Nearby!',
          notificationMessage || `A new drop is ${distance.toFixed(1)} miles from you`,
          {
            type: 'nearby_admin_drop',
            dropId,
            distance: distance.toFixed(1),
            isAdminDrop: true,
          }
        );
        notificationsSent++;
        notificationDetails.push({
          username: user.username || user.id,
          distance: distance.toFixed(2),
          location: [user.last_known_lat, user.last_known_lon]
        });
      }
    }

    console.log(`\n📬 Notification Summary:`);
    console.log(`   Total sent: ${notificationsSent}`);
    console.log(`   Recipients:`, JSON.stringify(notificationDetails, null, 2));

    return notificationsSent;
  } catch (error) {
    console.error('Error notifying nearby users of admin drop:', error);
    // Don't throw - notification failure shouldn't break drop creation
    return 0;
  }
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Create Supabase client with service role for admin access
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    // Parse request body
    const dropData = await req.json()

    console.log('📦 Creating admin drop:', dropData);

    // Create the admin drop
    const { data: newDrop, error: dropError } = await supabase
      .from('admin_drops')
      .insert({
        latitude: dropData.latitude,
        longitude: dropData.longitude,
        media_url: dropData.media_url || null,
        media_type: dropData.media_type || null,
        drop_type: dropData.drop_type || 'test',
        reward_amount: dropData.reward_amount || 0,
        title: dropData.title,
        description: dropData.description || null,
        icon_type: dropData.icon_type || 'coin',
        icon_url: dropData.icon_url || null,
        radius: dropData.radius || 100, // in feet (not meters)
        view_limit: dropData.view_limit !== undefined ? dropData.view_limit : null,
        expires_at: dropData.expires_at || null,
        notification_message: dropData.notification_message || null,
        notification_radius_miles: dropData.notification_radius_miles || 5.0,
        created_by: dropData.created_by,
      })
      .select()
      .single();

    if (dropError) {
      console.error('❌ Error creating admin drop:', dropError);
      throw dropError;
    }

    console.log('✅ Admin drop created:', newDrop.id);

    // Send notifications to nearby users if notification message is provided
    let notificationsSent = 0;
    if (dropData.notification_message && dropData.notification_radius_miles) {
      console.log(`📬 Sending notifications within ${dropData.notification_radius_miles} miles...`);
      notificationsSent = await notifyNearbyUsersOfAdminDrop(
        supabase,
        newDrop.id,
        newDrop.latitude,
        newDrop.longitude,
        dropData.notification_radius_miles,
        dropData.notification_message
      );
    }

    return new Response(
      JSON.stringify({
        success: true,
        drop: newDrop,
        notificationsSent,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('❌ Fatal error:', error);
    return new Response(
      JSON.stringify({ error: error.message }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' }, status: 500 }
    )
  }
})
