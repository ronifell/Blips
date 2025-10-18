// Supabase Edge Function to process newly activated scheduled blips
// This runs periodically (via pg_cron) to send notifications when scheduled blips go live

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

    console.log('🔍 Checking for activated scheduled blips...');

    // Find scheduled blips that have activated but haven't been notified yet
    const { data: activatedBlips, error: blipsError } = await supabase
      .from('blips')
      .select('id, user_id, latitude, longitude')
      .eq('is_scheduled', true)
      .eq('activation_notified', false)
      .lte('scheduled_at', new Date().toISOString())
      .limit(50); // Process max 50 blips per run to avoid timeouts

    if (blipsError) {
      console.error('❌ Error fetching activated blips:', blipsError);
      throw blipsError;
    }

    if (!activatedBlips || activatedBlips.length === 0) {
      console.log('✅ No activated scheduled blips found');
      return new Response(
        JSON.stringify({ success: true, processed: 0 }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    console.log(`📬 Found ${activatedBlips.length} activated scheduled blips to process`);

    let totalNotificationsSent = 0;

    // Process each activated blip
    for (const blip of activatedBlips) {
      try {
        // Get blip creator's username
        const { data: creator } = await supabase
          .from('users')
          .select('username')
          .eq('id', blip.user_id)
          .single();

        if (!creator) {
          console.log(`⚠️ Blip ${blip.id}: Creator not found, skipping`);
          continue;
        }

        // Get creator's friends
        const { data: friendRequests } = await supabase
          .from('friend_requests')
          .select('sender_id, receiver_id')
          .eq('status', 'accepted')
          .or(`sender_id.eq.${blip.user_id},receiver_id.eq.${blip.user_id}`);

        if (!friendRequests || friendRequests.length === 0) {
          console.log(`Blip ${blip.id}: No friends to notify`);
          // Still mark as notified even if no friends
          await supabase
            .from('blips')
            .update({ activation_notified: true })
            .eq('id', blip.id);
          continue;
        }

        // Extract friend IDs
        const friendIds = friendRequests.map(req =>
          req.sender_id === blip.user_id ? req.receiver_id : req.sender_id
        );

        // Get friends' last known locations (only recent ones - within last 4 hours)
        const fourHoursAgo = new Date();
        fourHoursAgo.setHours(fourHoursAgo.getHours() - 4);

        const { data: friendLocations } = await supabase
          .from('users')
          .select('id, username, last_known_lat, last_known_lon, last_location_update, push_token')
          .in('id', friendIds)
          .not('last_known_lat', 'is', null)
          .not('last_known_lon', 'is', null)
          .gte('last_location_update', fourHoursAgo.toISOString());

        if (!friendLocations || friendLocations.length === 0) {
          console.log(`Blip ${blip.id}: No friends with recent location data`);
          // Still mark as notified
          await supabase
            .from('blips')
            .update({ activation_notified: true })
            .eq('id', blip.id);
          continue;
        }

        // Find friends within 5 miles and send notifications
        let notificationsSent = 0;
        for (const friend of friendLocations) {
          if (!friend.push_token) continue; // Skip if no push token

          const distance = calculateDistance(
            blip.latitude,
            blip.longitude,
            friend.last_known_lat!,
            friend.last_known_lon!
          );

          if (distance <= 5) {
            await sendPushNotification(
              friend.push_token,
              '📍 Scheduled blip just went live!',
              `@${creator.username}'s scheduled blip just posted ${distance.toFixed(1)} miles from you`,
              {
                type: 'nearby_friend_blip',
                blipId: blip.id,
                creatorUsername: creator.username,
                distance: distance.toFixed(1),
              }
            );
            notificationsSent++;
          }
        }

        console.log(`✅ Blip ${blip.id}: Sent ${notificationsSent} notifications`);
        totalNotificationsSent += notificationsSent;

        // Mark blip as notified
        await supabase
          .from('blips')
          .update({ activation_notified: true })
          .eq('id', blip.id);

      } catch (blipError) {
        console.error(`❌ Error processing blip ${blip.id}:`, blipError);
        // Continue processing other blips even if one fails
      }
    }

    console.log(`🎉 Complete! Processed ${activatedBlips.length} blips, sent ${totalNotificationsSent} total notifications`);

    return new Response(
      JSON.stringify({
        success: true,
        processed: activatedBlips.length,
        notificationsSent: totalNotificationsSent,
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
