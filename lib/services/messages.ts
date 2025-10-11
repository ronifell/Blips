import { supabase } from '../supabase';
import { logger } from '../utils/logger';

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  content: string;
  created_at: string;
  is_read: boolean;
  read_at: string | null;
}

export interface Conversation {
  id: string;
  created_at: string;
  updated_at: string;
  other_user: {
    id: string;
    username: string;
    avatar_url: string | null;
  };
  last_message: Message | null;
  unread_count: number;
}

/**
 * Get or create a conversation between two users
 */
export async function getOrCreateConversation(userId1: string, userId2: string): Promise<string | null> {
  try {
    // Check if conversation already exists
    const { data: existingConv, error: searchError } = await supabase
      .rpc('find_conversation_between_users', {
        user1: userId1,
        user2: userId2
      });

    if (searchError) {
      logger.error('Error searching for conversation:', searchError);
    }

    if (existingConv && existingConv.length > 0) {
      return existingConv[0].conversation_id;
    }

    // Create new conversation
    const { data: newConv, error: convError } = await supabase
      .from('conversations')
      .insert({})
      .select()
      .single();

    if (convError || !newConv) {
      logger.error('Error creating conversation:', convError);
      return null;
    }

    // Add both participants
    const { error: participantsError } = await supabase
      .from('conversation_participants')
      .insert([
        { conversation_id: newConv.id, user_id: userId1 },
        { conversation_id: newConv.id, user_id: userId2 },
      ]);

    if (participantsError) {
      logger.error('Error adding participants:', participantsError);
      return null;
    }

    return newConv.id;
  } catch (error) {
    logger.error('Error in getOrCreateConversation:', error);
    return null;
  }
}

/**
 * Send a message in a conversation
 */
export async function sendMessage(conversationId: string, senderId: string, content: string): Promise<Message | null> {
  try {
    const { data, error } = await supabase
      .from('messages')
      .insert({
        conversation_id: conversationId,
        sender_id: senderId,
        content: content.trim(),
      })
      .select()
      .single();

    if (error) {
      logger.error('Error sending message:', error);
      return null;
    }

    return data;
  } catch (error) {
    logger.error('Error in sendMessage:', error);
    return null;
  }
}

/**
 * Get messages for a conversation
 */
export async function getMessages(conversationId: string, limit: number = 50): Promise<Message[]> {
  try {
    const { data, error } = await supabase
      .from('messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      logger.error('Error fetching messages:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error('Error in getMessages:', error);
    return [];
  }
}

/**
 * Get all conversations for a user
 * OPTIMIZED: Uses a single RPC call instead of N+1 queries
 */
export async function getUserConversations(userId: string): Promise<Conversation[]> {
  try {
    // Use optimized RPC function that performs all joins in a single query
    const { data, error } = await supabase
      .rpc('get_user_conversations_optimized', {
        p_user_id: userId
      });

    if (error) {
      logger.error('Error fetching conversations:', error);
      return [];
    }

    if (!data || data.length === 0) {
      return [];
    }

    // Transform RPC result to match expected Conversation interface
    const conversations: Conversation[] = data.map((row: any) => ({
      id: row.conversation_id,
      created_at: row.conversation_created_at,
      updated_at: row.conversation_updated_at,
      other_user: {
        id: row.other_user_id || '',
        username: row.other_user_username || 'Unknown',
        avatar_url: row.other_user_avatar_url,
      },
      last_message: row.last_message_id ? {
        id: row.last_message_id,
        conversation_id: row.conversation_id,
        sender_id: row.last_message_sender_id,
        content: row.last_message_content,
        created_at: row.last_message_created_at,
        is_read: row.last_message_is_read,
        read_at: row.last_message_read_at,
      } : null,
      unread_count: Number(row.unread_count) || 0,
    }));

    return conversations;
  } catch (error) {
    logger.error('Error in getUserConversations:', error);
    return [];
  }
}

/**
 * Mark messages as read
 */
export async function markMessagesAsRead(conversationId: string, userId: string): Promise<void> {
  try {
    await supabase
      .from('messages')
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq('conversation_id', conversationId)
      .eq('is_read', false)
      .neq('sender_id', userId);
  } catch (error) {
    logger.error('Error marking messages as read:', error);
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
 * Subscribe to message read status updates
 */
export function subscribeToReadReceipts(
  conversationId: string,
  onMessageRead: (message: Message) => void
) {
  return supabase
    .channel(`read_receipts:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'messages',
        filter: `conversation_id=eq.${conversationId}`,
      },
      (payload) => {
        // Only trigger if is_read changed to true
        if ((payload.new as Message).is_read) {
          onMessageRead(payload.new as Message);
        }
      }
    )
    .subscribe();
}
