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
  data?: any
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
    const message = {
      to: userData.push_token,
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
  blipId: string
): Promise<void> {
  await sendPushNotification(
    blipOwnerUserId,
    '❤️ New Like!',
    `${likerUsername} liked your blip`,
    {
      type: 'like',
      blipId,
    }
  );
}

/**
 * Send notification when someone comments on a blip
 */
export async function sendBlipCommentNotification(
  blipOwnerUserId: string,
  commenterUsername: string,
  blipId: string,
  commentId: string
): Promise<void> {
  await sendPushNotification(
    blipOwnerUserId,
    '💬 New Comment!',
    `${commenterUsername} commented on your blip`,
    {
      type: 'comment',
      blipId,
      commentId,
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
