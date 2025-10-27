import { supabase } from '../supabase';
import { logger } from '../utils/logger';
import { sendDirectMessageNotification } from './notifications';

export interface Conversation {
  id: string;
  participant1_id: string;
  participant2_id: string;
  is_accepted: boolean;
  last_message_at: string;
  created_at: string;
  updated_at: string;
  // Joined data
  other_user?: {
    id: string;
    username: string;
    avatar_url: string | null;
    is_verified?: boolean;
  };
  last_message?: {
    content: string;
    sender_id: string;
    created_at: string;
  };
  unread_count?: number;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  is_read: boolean;
  created_at: string;
  updated_at: string;
  // Joined data
  sender?: {
    username: string;
    avatar_url: string | null;
    is_verified?: boolean;
  };
}

/**
 * Check if two users are friends
 */
async function areUsersFriends(userId1: string, userId2: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('friend_requests')
      .select('id')
      .or(
        `and(sender_id.eq.${userId1},receiver_id.eq.${userId2}),and(sender_id.eq.${userId2},receiver_id.eq.${userId1})`
      )
      .eq('status', 'accepted')
      .maybeSingle();

    if (error) {
      logger.error('Error checking friendship:', error);
      return false;
    }

    return !!data;
  } catch (error) {
    logger.error('Error in areUsersFriends:', error);
    return false;
  }
}

/**
 * Get or create a conversation between two users
 * Ensures participant1_id < participant2_id for consistency
 */
export async function getOrCreateConversation(otherUserId: string): Promise<Conversation | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Ensure participant IDs are ordered correctly
    const [participant1, participant2] = [user.id, otherUserId].sort();

    // Try to find existing conversation
    let { data: conversation, error } = await supabase
      .from('conversations')
      .select('*')
      .eq('participant1_id', participant1)
      .eq('participant2_id', participant2)
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 = not found
      logger.error('Error fetching conversation:', error);
      throw error;
    }

    // If conversation doesn't exist, create it
    if (!conversation) {
      // Check if users are friends
      const areFriends = await areUsersFriends(user.id, otherUserId);

      const { data: newConversation, error: createError } = await supabase
        .from('conversations')
        .insert({
          participant1_id: participant1,
          participant2_id: participant2,
          is_accepted: areFriends, // Auto-accept if friends
        })
        .select()
        .single();

      if (createError) {
        logger.error('Error creating conversation:', createError);
        throw createError;
      }

      conversation = newConversation;
    }

    return conversation as Conversation;
  } catch (error) {
    logger.error('Error in getOrCreateConversation:', error);
    return null;
  }
}

/**
 * Send a message in a conversation
 */
export async function sendMessage(
  conversationId: string,
  content: string
): Promise<Message | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: user.id,
        content: content.trim(),
      })
      .select(`
        *,
        sender:users!messages_sender_id_fkey (
          username,
          avatar_url,
          is_verified
        )
      `)
      .single();

    if (error) {
      logger.error('Error sending message:', error);
      throw error;
    }

    // Send push notification to the recipient
    // Get the conversation to find the recipient
    const { data: conversation } = await supabase
      .from('conversations')
      .select('participant1_id, participant2_id')
      .eq('id', conversationId)
      .single();

    if (conversation) {
      // Find the recipient (the other participant)
      const recipientId = conversation.participant1_id === user.id
        ? conversation.participant2_id
        : conversation.participant1_id;

      // Get sender's username
      const senderUsername = data.sender?.username || 'Someone';

      // Send notification (don't await - run in background)
      sendDirectMessageNotification(
        recipientId,
        senderUsername,
        conversationId,
        data.id
      ).catch(err => {
        logger.error('Failed to send message notification:', err);
      });
    }

    return data as Message;
  } catch (error) {
    logger.error('Error in sendMessage:', error);
    return null;
  }
}

/**
 * Get all conversations for the current user
 * Separated into accepted conversations and message requests
 */
export async function getUserConversations(): Promise<{
  conversations: Conversation[];
  requests: Conversation[];
}> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Fetch all conversations where user is a participant
    const { data: conversations, error } = await supabase
      .from('conversations')
      .select('*')
      .or(`participant1_id.eq.${user.id},participant2_id.eq.${user.id}`)
      .order('last_message_at', { ascending: false });

    if (error) {
      logger.error('Error fetching conversations:', error);
      throw error;
    }

    if (!conversations) {
      return { conversations: [], requests: [] };
    }

    // OPTIMIZED: Batch all queries instead of N+1
    const otherUserIds = conversations.map(conv =>
      conv.participant1_id === user.id ? conv.participant2_id : conv.participant1_id
    );
    const conversationIds = conversations.map(c => c.id);

    // Batch query 1: Get all users at once
    const { data: users } = await supabase
      .from('users')
      .select('id, username, avatar_url, is_verified')
      .in('id', otherUserIds);
    const userMap = new Map(users?.map(u => [u.id, u]) || []);

    // Batch query 2: Get all last messages at once
    const { data: allMessages } = await supabase
      .from('messages')
      .select('conversation_id, content, sender_id, created_at')
      .in('conversation_id', conversationIds)
      .order('created_at', { ascending: false });

    const lastMessageMap = new Map();
    allMessages?.forEach(msg => {
      if (!lastMessageMap.has(msg.conversation_id)) {
        lastMessageMap.set(msg.conversation_id, msg);
      }
    });

    // Batch query 3: Get all unread counts at once
    const { data: unreadMessages } = await supabase
      .from('messages')
      .select('conversation_id, id')
      .in('conversation_id', conversationIds)
      .eq('is_read', false)
      .neq('sender_id', user.id);

    const unreadCountMap = new Map();
    unreadMessages?.forEach(msg => {
      const count = unreadCountMap.get(msg.conversation_id) || 0;
      unreadCountMap.set(msg.conversation_id, count + 1);
    });

    // Assemble enriched conversations
    const enrichedConversations = conversations.map(conv => {
      const otherUserId = conv.participant1_id === user.id
        ? conv.participant2_id
        : conv.participant1_id;

      return {
        ...conv,
        other_user: userMap.get(otherUserId),
        last_message: lastMessageMap.get(conv.id),
        unread_count: unreadCountMap.get(conv.id) || 0,
      };
    });

    // Separate into accepted conversations and requests
    const accepted = enrichedConversations.filter((conv) => conv.is_accepted);
    const requests = enrichedConversations.filter((conv) => !conv.is_accepted);

    // For requests, only show those where the OTHER user sent the first message
    const filteredRequests = await Promise.all(
      requests.map(async (conv) => {
        const { data: firstMessage } = await supabase
          .from('messages')
          .select('sender_id')
          .eq('conversation_id', conv.id)
          .order('created_at', { ascending: true })
          .limit(1)
          .single();

        // Only include if first message was from the other user
        return firstMessage && firstMessage.sender_id !== user.id ? conv : null;
      })
    );

    return {
      conversations: accepted as Conversation[],
      requests: filteredRequests.filter((r) => r !== null) as Conversation[],
    };
  } catch (error) {
    logger.error('Error in getUserConversations:', error);
    return { conversations: [], requests: [] };
  }
}

/**
 * Get all messages in a conversation
 */
export async function getConversationMessages(conversationId: string): Promise<Message[]> {
  try {
    const { data: messages, error } = await supabase
      .from('messages')
      .select(`
        *,
        sender:users!messages_sender_id_fkey (
          username,
          avatar_url,
          is_verified
        )
      `)
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });

    if (error) {
      logger.error('Error fetching messages:', error);
      throw error;
    }

    return (messages || []) as Message[];
  } catch (error) {
    logger.error('Error in getConversationMessages:', error);
    return [];
  }
}

/**
 * Mark messages as read
 */
export async function markMessagesAsRead(conversationId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('conversation_id', conversationId)
      .neq('sender_id', user.id) // Only mark others' messages as read
      .eq('is_read', false);

    if (error) {
      logger.error('Error marking messages as read:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in markMessagesAsRead:', error);
    return false;
  }
}

/**
 * Accept a message request
 */
export async function acceptMessageRequest(conversationId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('conversations')
      .update({ is_accepted: true })
      .eq('id', conversationId);

    if (error) {
      logger.error('Error accepting message request:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in acceptMessageRequest:', error);
    return false;
  }
}

/**
 * Decline a message request (delete the conversation)
 */
export async function declineMessageRequest(conversationId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', conversationId);

    if (error) {
      logger.error('Error declining message request:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in declineMessageRequest:', error);
    return false;
  }
}

/**
 * Delete a conversation
 */
export async function deleteConversation(conversationId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('conversations')
      .delete()
      .eq('id', conversationId);

    if (error) {
      logger.error('Error deleting conversation:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in deleteConversation:', error);
    return false;
  }
}

/**
 * Get total unread message count
 */
export async function getTotalUnreadCount(): Promise<number> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return 0;
    }

    // Get all conversations for the user
    const { data: conversations } = await supabase
      .from('conversations')
      .select('id')
      .or(`participant1_id.eq.${user.id},participant2_id.eq.${user.id}`)
      .eq('is_accepted', true); // Only count accepted conversations

    if (!conversations) {
      return 0;
    }

    // Count unread messages across all conversations
    const conversationIds = conversations.map((c) => c.id);

    if (conversationIds.length === 0) {
      return 0;
    }

    const { count } = await supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .in('conversation_id', conversationIds)
      .eq('is_read', false)
      .neq('sender_id', user.id);

    return count || 0;
  } catch (error) {
    logger.error('Error in getTotalUnreadCount:', error);
    return 0;
  }
}

/**
 * Subscribe to new messages in a conversation
 */
export function subscribeToMessages(
  conversationId: string,
  onNewMessage: (message: Message) => void
) {
  return supabase
    .channel(`messages:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        onNewMessage(payload.new as Message);
      }
    )
    .subscribe();
}

/**
 * Subscribe to conversation updates (for message requests)
 */
export function subscribeToConversations(
  userId: string,
  onConversationUpdate: (conversation: Conversation) => void
) {
  return supabase
    .channel(`conversations:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'conversations',
      },
      (payload) => {
        const conv = payload.new as Conversation;
        // Only notify if user is a participant
        if (conv.participant1_id === userId || conv.participant2_id === userId) {
          onConversationUpdate(conv);
        }
      }
    )
    .subscribe();
}
