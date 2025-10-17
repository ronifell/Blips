import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { useAuth } from '../contexts/AuthContext';

interface InAppNotification {
  id: string;
  message: string;
  type: 'like' | 'follow' | 'friend_request' | 'comment' | 'message';
  blipId?: string;
  userId?: string;
  conversationId?: string;
}

export function useNotificationListener() {
  const { user } = useAuth();
  const [notification, setNotification] = useState<InAppNotification | null>(null);

  useEffect(() => {
    if (!user) return;

    // Get user's blip IDs
    const getUserBlipIds = async () => {
      const { data } = await supabase
        .from('blips')
        .select('id')
        .eq('user_id', user.id);

      return data?.map(b => b.id) || [];
    };

    const setupSubscriptions = async () => {
      const blipIds = await getUserBlipIds();

      if (blipIds.length === 0) return;

      // Subscribe to likes on user's blips
      const likesSubscription = supabase
        .channel('blip_likes_notifications')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'blip_likes',
            filter: `blip_id=in.(${blipIds.join(',')})`,
          },
          async (payload) => {
            // Don't show notification for own likes
            if (payload.new.user_id === user.id) return;

            // Get liker's username
            const { data: userData } = await supabase
              .from('users')
              .select('username')
              .eq('id', payload.new.user_id)
              .single();

            if (userData) {
              setNotification({
                id: payload.new.id,
                message: `${userData.username} liked your blip`,
                type: 'like',
                blipId: payload.new.blip_id,
                userId: payload.new.user_id,
              });

              // Clear notification after 5 seconds
              setTimeout(() => setNotification(null), 5000);
            }
          }
        )
        .subscribe();

      // Subscribe to comments on user's blips
      const commentsSubscription = supabase
        .channel('blip_comments_notifications')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'blip_comments',
            filter: `blip_id=in.(${blipIds.join(',')})`,
          },
          async (payload) => {
            // Don't show notification for own comments
            if (payload.new.user_id === user.id) return;

            // Get commenter's username
            const { data: userData } = await supabase
              .from('users')
              .select('username')
              .eq('id', payload.new.user_id)
              .single();

            if (userData) {
              setNotification({
                id: payload.new.id,
                message: `${userData.username} commented on your blip`,
                type: 'comment',
                blipId: payload.new.blip_id,
                userId: payload.new.user_id,
              });

              // Clear notification after 5 seconds
              setTimeout(() => setNotification(null), 5000);
            }
          }
        )
        .subscribe();

      // Subscribe to new followers
      const followersSubscription = supabase
        .channel('followers_notifications')
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'followers',
            filter: `following_id=eq.${user.id}`,
          },
          async (payload) => {
            // Get follower's username
            const { data: userData } = await supabase
              .from('users')
              .select('username')
              .eq('id', payload.new.follower_id)
              .single();

            if (userData) {
              setNotification({
                id: payload.new.id,
                message: `${userData.username} started following you`,
                type: 'follow',
                userId: payload.new.follower_id,
              });

              // Clear notification after 5 seconds
              setTimeout(() => setNotification(null), 5000);
            }
          }
        )
        .subscribe();

      // Subscribe to new messages in accepted conversations
      const getAcceptedConversations = async () => {
        const { data } = await supabase
          .from('conversations')
          .select('id')
          .or(`participant1_id.eq.${user.id},participant2_id.eq.${user.id}`)
          .eq('is_accepted', true);

        return data?.map(c => c.id) || [];
      };

      const acceptedConvIds = await getAcceptedConversations();

      let messagesSubscription = null;
      if (acceptedConvIds.length > 0) {
        messagesSubscription = supabase
          .channel('messages_notifications')
          .on(
            'postgres_changes',
            {
              event: 'INSERT',
              schema: 'public',
              table: 'messages',
              filter: `conversation_id=in.(${acceptedConvIds.join(',')})`,
            },
            async (payload) => {
              // Don't show notification for own messages
              if (payload.new.sender_id === user.id) return;

              // Get sender's username
              const { data: userData } = await supabase
                .from('users')
                .select('username')
                .eq('id', payload.new.sender_id)
                .single();

              if (userData) {
                setNotification({
                  id: payload.new.id,
                  message: `${userData.username} sent you a message`,
                  type: 'message',
                  conversationId: payload.new.conversation_id,
                  userId: payload.new.sender_id,
                });

                // Clear notification after 5 seconds
                setTimeout(() => setNotification(null), 5000);
              }
            }
          )
          .subscribe();
      }

      return () => {
        likesSubscription.unsubscribe();
        commentsSubscription.unsubscribe();
        followersSubscription.unsubscribe();
        if (messagesSubscription) messagesSubscription.unsubscribe();
      };
    };

    setupSubscriptions();
  }, [user]);

  const clearNotification = () => setNotification(null);

  return { notification, clearNotification };
}
