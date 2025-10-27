import { useEffect, useRef } from 'react';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { logger } from '../utils/logger';
import { supabase } from '../supabase';

/**
 * Hook to handle push notification taps and navigate to appropriate screens
 */
export function useNotificationHandler() {
  const router = useRouter();
  const notificationListener = useRef<Notifications.Subscription>();
  const responseListener = useRef<Notifications.Subscription>();

  useEffect(() => {
    // Delay listener setup to ensure all components are mounted
    const setupTimeout = setTimeout(() => {
      // Handle notification taps when app is in foreground
      notificationListener.current = Notifications.addNotificationReceivedListener(notification => {
        logger.log('📬 Notification received (foreground):', notification);
      });

      // Handle notification taps (app in background or killed)
      responseListener.current = Notifications.addNotificationResponseReceivedListener(async response => {
        const data = response.notification.request.content.data;
        logger.log('📬 Notification tapped:', data);

        await handleNotificationTap(data);
      });
    }, 1500);

    return () => {
      clearTimeout(setupTimeout);
      if (notificationListener.current) {
        notificationListener.current.remove();
      }
      if (responseListener.current) {
        responseListener.current.remove();
      }
    };
  }, []);

  const handleNotificationTap = async (data: any) => {
    try {
      const type = data.type;

      switch (type) {
        case 'like':
          // Navigate to notifications page
          router.push('/tabs/notifications');
          break;

        case 'comment':
        case 'comment_reply':
          // Navigate to blip with comments open
          if (data.blipId) {
            // Get blip video URL
            const { data: blip } = await supabase
              .from('blips')
              .select('video_url')
              .eq('id', data.blipId)
              .single();

            router.push({
              pathname: '/blip/viewer',
              params: {
                blipId: data.blipId,
                videoUrl: blip?.video_url,
                openComments: 'true',
                initialCommentId: data.commentId,
              },
            });
          }
          break;

        case 'comment_like':
          // Navigate to blip with comments open
          if (data.blipId) {
            const { data: blip } = await supabase
              .from('blips')
              .select('video_url')
              .eq('id', data.blipId)
              .single();

            router.push({
              pathname: '/blip/viewer',
              params: {
                blipId: data.blipId,
                videoUrl: blip?.video_url,
                openComments: 'true',
                initialCommentId: data.commentId,
              },
            });
          }
          break;

        case 'owner_engaged':
          // Navigate to blip with comments open and remote access enabled
          if (data.blipId) {
            const { data: blip } = await supabase
              .from('blips')
              .select('video_url')
              .eq('id', data.blipId)
              .single();

            router.push({
              pathname: '/blip/viewer',
              params: {
                blipId: data.blipId,
                videoUrl: blip?.video_url,
                openComments: 'true',
                initialCommentId: data.commentId,
                isRemoteAccess: 'true',
              },
            });
          }
          break;

        case 'nearby_friend_blip':
          // Navigate to map and focus on the blip
          if (data.blipId) {
            router.push({
              pathname: '/MapScreen',
              params: {
                focusBlipId: data.blipId,
              },
            });
          }
          break;

        case 'nearby_admin_drop':
          // Navigate to map and focus on the admin drop
          if (data.dropId) {
            router.push({
              pathname: '/MapScreen',
              params: {
                focusDropId: data.dropId,
              },
            });
          }
          break;

        case 'video_reply':
          // Navigate to video replies tab in notifications
          router.push('/tabs/notifications?tab=video-replies');
          break;

        case 'personalized_blip':
          // Navigate to map and focus on the personalized blip
          if (data.blipId) {
            router.push({
              pathname: '/MapScreen',
              params: {
                focusBlipId: data.blipId,
              },
            });
          }
          break;

        case 'direct_message':
          // Navigate to the conversation
          if (data.conversationId) {
            router.push({
              pathname: '/messages/conversation',
              params: {
                conversationId: data.conversationId,
              },
            });
          } else {
            // If no conversation ID, just navigate to messages tab
            router.push('/tabs/messages');
          }
          break;

        case 'announcement':
          // Navigate to explore tab to view the announcement
          if (data.blipId) {
            router.push({
              pathname: '/tabs/explore',
              params: {
                focusBlipId: data.blipId,
              },
            });
          } else {
            // If no blip ID, just navigate to explore tab
            router.push('/tabs/explore');
          }
          break;

        default:
          logger.log('Unknown notification type:', type);
          break;
      }
    } catch (error) {
      logger.error('Error handling notification tap:', error);
    }
  };

  return null;
}
