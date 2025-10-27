import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { supabase } from '../supabase';
import Constants from 'expo-constants';
import { logger } from '../utils/logger';

// Configure notification handler
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

/**
 * Register for push notifications and save token to database
 */
export async function registerForPushNotificationsAsync(userId: string): Promise<string | null> {
  // CRITICAL FIX: Run notification registration in background - don't block auth flow
  setTimeout(async () => {
    try {
      let token = null;

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#FF231F7C',
        });
      }

      if (Device.isDevice) {
        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;

        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }

        if (finalStatus !== 'granted') {
          logger.log('Failed to get push token for push notification!');
          return null;
        }

        try {
          const projectId = Constants.expoConfig?.extra?.eas?.projectId;

          if (!projectId) {
            logger.log('No EAS project ID found. Skipping push notifications setup.');
            logger.log('Push notifications will work once you deploy with EAS Build.');
            return null;
          }

          token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
          logger.log('✅ Push token registered:', token);

          // Save token to database
          await supabase
            .from('users')
            .update({ push_token: token })
            .eq('id', userId);

        } catch (error) {
          logger.error('❌ Error getting push token:', error);
        }
      } else {
        logger.log('Must use physical device for Push Notifications');
      }
    } catch (error) {
      logger.error('❌ Error in notification registration:', error);
    }
  }, 0);

  // Return immediately - don't wait for notifications
  return null;
}

/**
 * Send a push notification to a user
 */
export async function sendPushNotification(
  userId: string,
  title: string,
  body: string,
  data?: any,
  imageUrl?: string | null
): Promise<void> {
  try {
    // Get user's push token
    const { data: userData } = await supabase
      .from('users')
      .select('push_token')
      .eq('id', userId)
      .single();

    if (!userData?.push_token) {
      logger.log('User has no push token');
      return;
    }

    // Send push notification via Expo Push API
    const message: any = {
      to: userData.push_token,
      sound: 'default',
      title,
      body,
      data,
    };

    // Add image to notification if provided (for Android rich notifications)
    if (imageUrl) {
      message.image = imageUrl;
    }

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });

    logger.log('Push notification sent successfully');
  } catch (error) {
    logger.error('Error sending push notification:', error);
  }
}

/**
 * Send notification when someone likes a blip
 */
export async function sendBlipLikeNotification(
  blipOwnerUserId: string,
  likerUsername: string,
  blipId: string,
  likerId?: string
): Promise<void> {
  let message = `${likerUsername} liked your blip`;
  let thumbnailUrl: string | null = null;

  // Check if this is a personalized blip and if the liker is a recipient
  if (likerId) {
    try {
      // Check if blip is personalized and if liker is a recipient
      const { data: recipientData } = await supabase
        .from('blip_recipients')
        .select('recipient_id')
        .eq('blip_id', blipId)
        .eq('recipient_id', likerId)
        .single();

      if (recipientData) {
        // This is a personalized blip and the liker is the recipient
        message = `@${likerUsername} liked the blip you left for them`;

        // Fetch thumbnail for personalized blip notifications
        try {
          const { data: blipData } = await supabase
            .from('blips')
            .select('thumbnail_url')
            .eq('id', blipId)
            .single();

          if (blipData?.thumbnail_url) {
            thumbnailUrl = blipData.thumbnail_url;
          }
        } catch (thumbnailError) {
          logger.log('Could not fetch thumbnail for notification');
        }
      }
    } catch (error) {
      // If query fails or no match, use default message
      logger.log('Not a personalized blip interaction');
    }
  }

  await sendPushNotification(
    blipOwnerUserId,
    '❤️ New Like!',
    message,
    {
      type: 'like',
      blipId,
      thumbnailUrl,
    },
    thumbnailUrl // Pass thumbnail as image parameter
  );
}

/**
 * Send notification when someone comments on a blip
 */
export async function sendBlipCommentNotification(
  blipOwnerUserId: string,
  commenterUsername: string,
  blipId: string,
  commentId: string,
  commenterId?: string
): Promise<void> {
  let message = `${commenterUsername} commented on your blip`;

  // Check if this is a personalized blip and if the commenter is a recipient
  if (commenterId) {
    try {
      // Check if blip is personalized and if commenter is a recipient
      const { data: recipientData } = await supabase
        .from('blip_recipients')
        .select('recipient_id')
        .eq('blip_id', blipId)
        .eq('recipient_id', commenterId)
        .single();

      if (recipientData) {
        // This is a personalized blip and the commenter is the recipient
        message = `@${commenterUsername} left a comment on the blip you left for them`;
      }
    } catch (error) {
      // If query fails or no match, use default message
      logger.log('Not a personalized blip interaction');
    }
  }

  await sendPushNotification(
    blipOwnerUserId,
    '💬 New Comment!',
    message,
    {
      type: 'comment',
      blipId,
      commentId,
    }
  );
}

/**
 * Send notification when someone sends a video reply to a blip
 */
export async function sendVideoReplyNotification(
  blipOwnerUserId: string,
  replierUsername: string,
  blipId: string,
  videoReplyId: string,
  replierId?: string
): Promise<void> {
  let message = `${replierUsername} sent you a video reply`;

  // Check if this is a personalized blip and if the replier is a recipient
  if (replierId) {
    try {
      // Check if blip is personalized and if replier is a recipient
      const { data: recipientData } = await supabase
        .from('blip_recipients')
        .select('recipient_id')
        .eq('blip_id', blipId)
        .eq('recipient_id', replierId)
        .single();

      if (recipientData) {
        // This is a personalized blip and the replier is the recipient
        message = `@${replierUsername} sent you a video reply to the blip you left for them`;
      }
    } catch (error) {
      // If query fails or no match, use default message
      logger.log('Not a personalized blip interaction');
    }
  }

  await sendPushNotification(
    blipOwnerUserId,
    '📹 New Video Reply!',
    message,
    {
      type: 'video_reply',
      blipId,
      videoReplyId,
    }
  );
}

/**
 * Send notification when someone likes a video reply
 */
export async function sendVideoReplyLikeNotification(
  replyOwnerId: string,
  likerUsername: string,
  blipId: string,
  replyId: string,
  isBlipOwner: boolean
): Promise<void> {
  // Make the notification extra special if the blip owner liked their reply
  const title = isBlipOwner ? '🎉 Blip Owner Liked Your Reply!' : '❤️ Reply Liked!';
  const body = isBlipOwner
    ? `@${likerUsername} (blip owner) liked your video reply!`
    : `${likerUsername} liked your video reply`;

  await sendPushNotification(
    replyOwnerId,
    title,
    body,
    {
      type: 'video_reply_like',
      blipId,
      replyId,
      isBlipOwner,
    }
  );
}

/**
 * Send notification when someone replies to a comment
 */
export async function sendCommentReplyNotification(
  originalCommenterUserId: string,
  replierUsername: string,
  blipId: string,
  commentId: string
): Promise<void> {
  await sendPushNotification(
    originalCommenterUserId,
    '💬 New Reply!',
    `${replierUsername} replied to your comment`,
    {
      type: 'comment_reply',
      blipId,
      commentId,
    }
  );
}

/**
 * Send notification when someone likes a comment
 */
export async function sendCommentLikeNotification(
  commentOwnerUserId: string,
  likerUsername: string,
  blipId: string,
  commentId: string
): Promise<void> {
  await sendPushNotification(
    commentOwnerUserId,
    '❤️ Comment Liked!',
    `${likerUsername} liked your comment`,
    {
      type: 'comment_like',
      blipId,
      commentId,
    }
  );
}

/**
 * Send consolidated notification when blip owner engages with a comment
 * (likes and/or replies), enabling remote access
 */
export async function sendOwnerEngagedNotification(
  commentOwnerUserId: string,
  blipOwnerUsername: string,
  blipId: string,
  commentId: string,
  actionType: 'liked' | 'replied' | 'liked_and_replied'
): Promise<void> {
  let actionText = '';
  switch (actionType) {
    case 'liked':
      actionText = 'liked';
      break;
    case 'replied':
      actionText = 'replied to';
      break;
    case 'liked_and_replied':
      actionText = 'liked and replied to';
      break;
  }

  await sendPushNotification(
    commentOwnerUserId,
    '🎉 Owner Engaged!',
    `@${blipOwnerUsername} ${actionText} your comment. You can now interact with this blip from anywhere.`,
    {
      type: 'owner_engaged',
      blipId,
      commentId,
      isRemoteAccess: true,
    }
  );
}

/**
 * Update user's last known location
 * Called when user views map or drops a blip
 */
export async function updateUserLocation(
  userId: string,
  latitude: number,
  longitude: number
): Promise<void> {
  try {
    await supabase
      .from('users')
      .update({
        last_known_lat: latitude,
        last_known_lon: longitude,
        last_location_update: new Date().toISOString(),
      })
      .eq('id', userId);

    logger.log('📍 Updated user location');
  } catch (error) {
    logger.error('Error updating user location:', error);
  }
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
 * Send notifications to friends who are nearby when a blip is created
 */
export async function notifyNearbyFriendsOfNewBlip(
  blipCreatorId: string,
  blipCreatorUsername: string,
  blipId: string,
  blipLat: number,
  blipLon: number
): Promise<void> {
  try {
    // Get user's friends
    const { data: friendRequests } = await supabase
      .from('friend_requests')
      .select('sender_id, receiver_id')
      .eq('status', 'accepted')
      .or(`sender_id.eq.${blipCreatorId},receiver_id.eq.${blipCreatorId}`);

    if (!friendRequests || friendRequests.length === 0) {
      logger.log('No friends to notify');
      return;
    }

    // Extract friend IDs
    const friendIds = friendRequests.map(req =>
      req.sender_id === blipCreatorId ? req.receiver_id : req.sender_id
    );

    // Get friends' last known locations (only recent ones - within last 4 hours)
    const fourHoursAgo = new Date();
    fourHoursAgo.setHours(fourHoursAgo.getHours() - 4);

    const { data: friendLocations } = await supabase
      .from('users')
      .select('id, username, last_known_lat, last_known_lon, last_location_update')
      .in('id', friendIds)
      .not('last_known_lat', 'is', null)
      .not('last_known_lon', 'is', null)
      .gte('last_location_update', fourHoursAgo.toISOString());

    if (!friendLocations || friendLocations.length === 0) {
      logger.log('No friends with recent location data');
      return;
    }

    // Find friends within 5 miles and send notifications
    let notificationsSent = 0;
    for (const friend of friendLocations) {
      const distance = calculateDistance(
        blipLat,
        blipLon,
        friend.last_known_lat!,
        friend.last_known_lon!
      );

      if (distance <= 5) {
        await sendPushNotification(
          friend.id,
          '📍 Friend dropped a blip nearby!',
          `@${blipCreatorUsername} just dropped a blip ${distance.toFixed(1)} miles from you`,
          {
            type: 'nearby_friend_blip',
            blipId,
            creatorUsername: blipCreatorUsername,
            distance: distance.toFixed(1),
          }
        );
        notificationsSent++;
      }
    }

    logger.log(`✅ Sent ${notificationsSent} nearby friend notifications`);
  } catch (error) {
    logger.error('Error notifying nearby friends:', error);
    // Don't throw - notification failure shouldn't break blip creation
  }
}

/**
 * Send notifications to ALL users nearby when an admin drop is created
 * Similar to friend notifications, but no friend requirement and uses configurable radius
 */
export async function notifyNearbyUsersOfAdminDrop(
  dropId: string,
  dropLat: number,
  dropLon: number,
  notificationRadiusMiles: number,
  notificationMessage: string
): Promise<void> {
  try {
    // Get all users' last known locations (only recent ones - within last 4 hours)
    const fourHoursAgo = new Date();
    fourHoursAgo.setHours(fourHoursAgo.getHours() - 4);

    const { data: userLocations } = await supabase
      .from('users')
      .select('id, username, last_known_lat, last_known_lon, last_location_update')
      .not('last_known_lat', 'is', null)
      .not('last_known_lon', 'is', null)
      .gte('last_location_update', fourHoursAgo.toISOString());

    if (!userLocations || userLocations.length === 0) {
      logger.log('No users with recent location data');
      return;
    }

    // Find users within the specified radius and send notifications
    let notificationsSent = 0;
    for (const user of userLocations) {
      const distance = calculateDistance(
        dropLat,
        dropLon,
        user.last_known_lat!,
        user.last_known_lon!
      );

      if (distance <= notificationRadiusMiles) {
        await sendPushNotification(
          user.id,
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
      }
    }

    logger.log(`✅ Sent ${notificationsSent} nearby user notifications for admin drop`);
  } catch (error) {
    logger.error('Error notifying nearby users of admin drop:', error);
    // Don't throw - notification failure shouldn't break drop creation
  }
}

/**
 * Send notification when someone creates a personalized blip for specific recipients
 */
export async function sendPersonalizedBlipNotifications(
  blipId: string,
  creatorId: string,
  creatorUsername: string,
  recipientIds: string[],
  latitude?: number,
  longitude?: number
): Promise<void> {
  try {
    logger.log(`Sending personalized blip notifications to ${recipientIds.length} recipients`);

    // Send push notifications and create in-app notifications for each recipient
    for (const recipientId of recipientIds) {
      // Send push notification with improved text and location data
      await sendPushNotification(
        recipientId,
        '💌 Personal Blip for You!',
        `@${creatorUsername} sent you a personal blip! Tap to view`,
        {
          type: 'personalized_blip',
          blipId,
          creatorId,
          creatorUsername,
          latitude,
          longitude,
        }
      );

      // Create in-app notification record
      const { error: notifError } = await supabase
        .from('personalized_blip_notifications')
        .insert({
          user_id: recipientId,
          blip_id: blipId,
          creator_id: creatorId,
        });

      if (notifError) {
        logger.error('Error creating personalized blip notification:', notifError);
        // Continue with other notifications even if one fails
      }
    }

    logger.log('✅ Personalized blip notifications sent successfully');
  } catch (error) {
    logger.error('Error sending personalized blip notifications:', error);
    // Don't throw - notification failure shouldn't break blip creation
  }
}

/**
 * Send notification when someone sends a direct message
 */
export async function sendDirectMessageNotification(
  recipientId: string,
  senderUsername: string,
  conversationId: string,
  messageId: string
): Promise<void> {
  try {
    await sendPushNotification(
      recipientId,
      'you just received a new message',
      `${senderUsername} sent you a direct message`,
      {
        type: 'direct_message',
        conversationId,
        messageId,
        senderUsername,
      }
    );

    logger.log('✅ Direct message notification sent successfully');
  } catch (error) {
    logger.error('Error sending direct message notification:', error);
    // Don't throw - notification failure shouldn't break message sending
  }
}

/**
 * Send notification to followers when someone posts an announcement
 * Only notifies followers within 20 miles of the announcement location
 */
export async function sendAnnouncementNotification(
  creatorId: string,
  creatorUsername: string,
  announcementId: string,
  announcementLat: number,
  announcementLon: number
): Promise<void> {
  try {
    // Get all users who are following the creator
    const { data: followers } = await supabase
      .from('followers')
      .select('follower_id')
      .eq('following_id', creatorId);

    if (!followers || followers.length === 0) {
      logger.log('No followers to notify about announcement');
      return;
    }

    // Get follower IDs
    const followerIds = followers.map(f => f.follower_id);

    // Get followers' last known locations (only recent ones - within last 4 hours)
    const fourHoursAgo = new Date();
    fourHoursAgo.setHours(fourHoursAgo.getHours() - 4);

    const { data: followerLocations } = await supabase
      .from('users')
      .select('id, last_known_lat, last_known_lon, last_location_update')
      .in('id', followerIds)
      .not('last_known_lat', 'is', null)
      .not('last_known_lon', 'is', null)
      .gte('last_location_update', fourHoursAgo.toISOString());

    if (!followerLocations || followerLocations.length === 0) {
      logger.log('No followers with recent location data');
      return;
    }

    // Find followers within 20 miles and send notifications (no distance in message)
    let notificationsSent = 0;
    for (const follower of followerLocations) {
      const distance = calculateDistance(
        announcementLat,
        announcementLon,
        follower.last_known_lat!,
        follower.last_known_lon!
      );

      // Only notify if within 20 miles (Explorer radius)
      if (distance <= 20) {
        await sendPushNotification(
          follower.id,
          '📢 New Announcement!',
          `@${creatorUsername} just posted an announcement`,
          {
            type: 'announcement',
            announcementId,
            creatorId,
            creatorUsername,
          }
        );
        notificationsSent++;
      }
    }

    logger.log(`✅ Sent ${notificationsSent} announcement notifications`);
  } catch (error) {
    logger.error('Error sending announcement notifications:', error);
    // Don't throw - notification failure shouldn't break announcement posting
  }
}
