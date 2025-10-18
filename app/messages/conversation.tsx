import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { supabase } from '../../lib/supabase';
import {
  getConversationMessages,
  sendMessage,
  markMessagesAsRead,
  subscribeToMessages,
  deleteConversation,
  Message,
} from '../../lib/services/messages';
import { logger } from '@/lib/utils/logger';
import { EmptyState } from '@/components/EmptyState';
import { useSubscriptionManager } from '../../lib/hooks/useSubscriptionManager';

export default function ConversationScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();
  const subManager = useSubscriptionManager();
  const params = useLocalSearchParams<{
    conversationId: string;
    userId: string;
    username: string;
  }>();

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [otherUserData, setOtherUserData] = useState<{
    avatar_url: string | null;
    is_verified: boolean;
  } | null>(null);
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    loadMessages();
    markAsRead();
    loadOtherUserData();
  }, []);

  // Set up real-time subscription with subscription manager
  useEffect(() => {
    if (!params.conversationId) return;

    const channel = subscribeToMessages(params.conversationId, (newMessage) => {
      // Only update if component is still mounted
      if (!subManager.isMounted()) return;

      setMessages((prev) => {
        // Check if message already exists (prevents duplicates)
        if (prev.some((msg) => msg.id === newMessage.id)) {
          return prev;
        }
        return [...prev, newMessage];
      });
      markAsRead();
      // Scroll to bottom when new message arrives
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    });

    // Register subscription with manager for tracking and auto-cleanup
    subManager.addSubscription(channel, `conversation-${params.conversationId}`);

    // Cleanup happens automatically via subscription manager
  }, [params.conversationId]);

  const loadMessages = async () => {
    try {
      setIsLoading(true);
      const msgs = await getConversationMessages(params.conversationId);
      setMessages(msgs);
      // Scroll to bottom after loading
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: false });
      }, 100);
    } catch (error) {
      logger.error('Error loading messages:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const markAsRead = async () => {
    await markMessagesAsRead(params.conversationId);
  };

  const loadOtherUserData = async () => {
    try {
      const { data } = await supabase
        .from('users')
        .select('avatar_url, is_verified')
        .eq('id', params.userId)
        .single();

      if (data) {
        setOtherUserData(data);
      }
    } catch (error) {
      logger.error('Error loading other user data:', error);
    }
  };

  const handleSend = async () => {
    if (!inputText.trim() || isSending) return;

    const messageContent = inputText.trim();
    setInputText('');
    setIsSending(true);

    try {
      const newMessage = await sendMessage(params.conversationId, messageContent);
      if (newMessage) {
        setMessages((prev) => {
          // Check if message already exists (prevents duplicates)
          if (prev.some((msg) => msg.id === newMessage.id)) {
            return prev;
          }
          return [...prev, newMessage];
        });
        // Scroll to bottom after sending
        setTimeout(() => {
          flatListRef.current?.scrollToEnd({ animated: true });
        }, 100);
      }
    } catch (error) {
      logger.error('Error sending message:', error);
      // Restore input on error
      setInputText(messageContent);
    } finally {
      setIsSending(false);
    }
  };

  const handleDeleteConversation = () => {
    Alert.alert(
      'Delete Conversation',
      'Are you sure you want to delete this conversation? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const success = await deleteConversation(params.conversationId);
            if (success) {
              router.back();
            } else {
              Alert.alert('Error', 'Failed to delete conversation');
            }
          },
        },
      ]
    );
  };

  const getTimeDisplay = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;

    // Show time for today's messages
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // Show date for older messages
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const renderMessage = ({ item, index }: { item: Message; index: number }) => {
    const isOwnMessage = item.sender_id === user?.id;
    const showTimestamp =
      index === messages.length - 1 ||
      new Date(messages[index + 1]?.created_at).getTime() -
        new Date(item.created_at).getTime() >
        300000; // 5 minutes

    return (
      <View style={styles.messageContainer}>
        <View
          style={[
            styles.messageBubble,
            isOwnMessage ? styles.ownMessageBubble : styles.otherMessageBubble,
            !isOwnMessage && isDarkMode && { backgroundColor: '#2A2A2A' },
          ]}
        >
          <Text
            style={[
              styles.messageText,
              isOwnMessage ? styles.ownMessageText : styles.otherMessageText,
              !isOwnMessage && isDarkMode && { color: '#FFFFFF' },
            ]}
          >
            {item.content}
          </Text>
        </View>
        {showTimestamp && (
          <Text
            style={[
              styles.timestamp,
              isOwnMessage ? styles.ownTimestamp : styles.otherTimestamp,
              isDarkMode && { color: '#A0A0A0' },
            ]}
          >
            {getTimeDisplay(item.created_at)}
          </Text>
        )}
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
    >
      {/* Header */}
      <View style={[
        styles.header,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderBottomColor: isDarkMode ? '#3A3A3A' : '#E0E0E0'
        }
      ]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={[styles.backIcon, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>←</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.headerCenter}
          onPress={() =>
            router.push({
              pathname: '/profile/[userId]',
              params: { userId: params.userId },
            })
          }
        >
          <View style={styles.headerAvatar}>
            {otherUserData?.avatar_url ? (
              <Image
                source={{ uri: otherUserData.avatar_url }}
                style={styles.headerAvatarImage}
              />
            ) : (
              <View style={styles.headerAvatarPlaceholder}>
                <Text style={styles.headerAvatarText}>
                  {params.username.charAt(0).toUpperCase()}
                </Text>
              </View>
            )}
          </View>
          <View style={styles.headerTitleContainer}>
            <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
              {params.username}
            </Text>
            {otherUserData?.is_verified && (
              <Ionicons name="checkmark-circle" size={16} color="#1DA1F2" />
            )}
          </View>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.deleteButton}
          onPress={handleDeleteConversation}
        >
          <Ionicons name="trash-outline" size={22} color="#FF6B9D" />
        </TouchableOpacity>
      </View>

      {/* Messages List */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={messages}
          renderItem={renderMessage}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.messagesContent}
          ListEmptyComponent={
            <EmptyState
              icon="👋"
              title="Start the conversation"
              description={`Say hi to ${params.username}!`}
              style={styles.emptyStateContainer}
            />
          }
          onContentSizeChange={() => {
            // Auto-scroll to bottom when content size changes
            if (messages.length > 0) {
              flatListRef.current?.scrollToEnd({ animated: true });
            }
          }}
        />
      )}

      {/* Input Bar */}
      <View style={[
        styles.inputContainer,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderTopColor: isDarkMode ? '#3A3A3A' : '#E0E0E0'
        }
      ]}>
        <TextInput
          style={[
            styles.input,
            {
              backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
              color: isDarkMode ? '#FFFFFF' : '#000'
            }
          ]}
          placeholder={`Message ${params.username}...`}
          placeholderTextColor={isDarkMode ? '#666' : '#999'}
          value={inputText}
          onChangeText={setInputText}
          multiline
          maxLength={1000}
        />
        <TouchableOpacity
          style={[styles.sendButton, (!inputText.trim() || isSending) && styles.sendButtonDisabled]}
          onPress={handleSend}
          disabled={!inputText.trim() || isSending}
        >
          {isSending ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.sendButtonText}>Send</Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  backButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
  },
  backIcon: {
    fontSize: 24,
    color: '#333',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  headerAvatar: {
    width: 32,
    height: 32,
    borderRadius: 16,
    overflow: 'hidden',
  },
  headerAvatarImage: {
    width: '100%',
    height: '100%',
  },
  headerAvatarPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerAvatarText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  placeholder: {
    width: 40,
  },
  deleteButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  messagesContent: {
    padding: 16,
    flexGrow: 1,
  },
  messageContainer: {
    marginBottom: 12,
  },
  messageBubble: {
    maxWidth: '75%',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  ownMessageBubble: {
    alignSelf: 'flex-end',
    backgroundColor: '#FF6B9D',
  },
  otherMessageBubble: {
    alignSelf: 'flex-start',
    backgroundColor: '#fff',
  },
  messageText: {
    fontSize: 15,
    lineHeight: 20,
  },
  ownMessageText: {
    color: '#fff',
  },
  otherMessageText: {
    color: '#333',
  },
  timestamp: {
    fontSize: 11,
    color: '#999',
    marginTop: 4,
  },
  ownTimestamp: {
    alignSelf: 'flex-end',
    marginRight: 8,
  },
  otherTimestamp: {
    alignSelf: 'flex-start',
    marginLeft: 8,
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: Platform.OS === 'ios' ? 34 : 12,
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
  },
  input: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 15,
    maxHeight: 100,
    marginRight: 8,
  },
  sendButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 70,
  },
  sendButtonDisabled: {
    backgroundColor: '#FFB3CC',
  },
  sendButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  emptyStateContainer: {
    flex: 1,
    minHeight: 300,
  },
});
