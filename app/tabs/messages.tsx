import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  RefreshControl,
  ActivityIndicator,
  Alert,
  Animated,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import {
  getUserConversations,
  acceptMessageRequest,
  declineMessageRequest,
  getTotalUnreadCount,
  subscribeToConversations,
  deleteConversation,
  Conversation,
} from '../../lib/services/messages';
import { logger } from '@/lib/utils/logger';
import { EmptyState } from '@/components/EmptyState';

type TabType = 'messages' | 'requests';

export default function MessagesScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();
  const [activeTab, setActiveTab] = useState<TabType>('messages');
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [requests, setRequests] = useState<Conversation[]>([]);
  const [totalUnreadCount, setTotalUnreadCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadConversations();
    loadUnreadCount();
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      loadConversations();
      loadUnreadCount();
    }, [])
  );

  // Set up real-time subscription
  useEffect(() => {
    if (!user) return;

    const subscription = subscribeToConversations(user.id, () => {
      loadConversations();
      loadUnreadCount();
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [user]);

  const loadConversations = useCallback(async () => {
    try {
      setIsLoading(true);
      const { conversations: convos, requests: reqs } = await getUserConversations();
      setConversations(convos);
      setRequests(reqs);
    } catch (error) {
      logger.error('Error loading conversations:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadUnreadCount = useCallback(async () => {
    const count = await getTotalUnreadCount();
    setTotalUnreadCount(count);
  }, []);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadConversations(), loadUnreadCount()]);
    setRefreshing(false);
  }, [loadConversations, loadUnreadCount]);

  const handleAcceptRequest = useCallback(async (conversationId: string) => {
    const success = await acceptMessageRequest(conversationId);
    if (success) {
      loadConversations();
    }
  }, [loadConversations]);

  const handleDeclineRequest = useCallback(async (conversationId: string) => {
    const success = await declineMessageRequest(conversationId);
    if (success) {
      loadConversations();
    }
  }, [loadConversations]);

  const handleDeleteConversation = useCallback((conversationId: string, username: string) => {
    Alert.alert(
      'Delete Conversation',
      `Delete conversation with ${username}? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            const success = await deleteConversation(conversationId);
            if (success) {
              loadConversations();
            } else {
              Alert.alert('Error', 'Failed to delete conversation');
            }
          },
        },
      ]
    );
  }, [loadConversations]);

  const getTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    if (diffDays < 7) return `${diffDays}d`;
    return date.toLocaleDateString();
  };

  const renderRightActions = (
    progress: Animated.AnimatedInterpolation<number>,
    dragX: Animated.AnimatedInterpolation<number>,
    item: Conversation
  ) => {
    const trans = dragX.interpolate({
      inputRange: [-100, 0],
      outputRange: [0, 100],
      extrapolate: 'clamp',
    });

    return (
      <Animated.View
        style={[
          styles.swipeableDeleteContainer,
          {
            transform: [{ translateX: trans }],
          },
        ]}
      >
        <TouchableOpacity
          style={styles.deleteAction}
          onPress={() => handleDeleteConversation(item.id, item.other_user?.username || 'Unknown')}
        >
          <Ionicons name="trash-outline" size={24} color="#fff" />
        </TouchableOpacity>
      </Animated.View>
    );
  };

  const renderConversation = ({ item }: { item: Conversation }) => {
    const isUnread = (item.unread_count || 0) > 0;
    const isFromUser = item.last_message?.sender_id === user?.id;

    return (
      <TouchableOpacity
        style={[
          styles.conversationItem,
          {
            backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
            borderBottomColor: isDarkMode ? '#3A3A3A' : '#F0F0F0'
          }
        ]}
        onPress={() =>
          router.push({
            pathname: '/messages/conversation',
            params: {
              conversationId: item.id,
              userId: item.other_user?.id,
              username: item.other_user?.username,
            },
          })
        }
        onLongPress={() => handleDeleteConversation(item.id, item.other_user?.username || 'Unknown')}
      >
          <View style={styles.avatar}>
            {item.other_user?.avatar_url ? (
              <Image
                source={{ uri: item.other_user.avatar_url }}
                style={styles.avatarImage}
              />
            ) : (
              <Text style={styles.avatarText}>
                {item.other_user?.username?.charAt(0).toUpperCase() || '?'}
              </Text>
            )}
          </View>

          <View style={styles.conversationContent}>
            <View style={styles.conversationHeader}>
              <View style={styles.usernameContainer}>
                <Text style={[
                  styles.username,
                  { color: isDarkMode ? '#FFFFFF' : '#333' },
                  isUnread && styles.unreadUsername
                ]}>
                  {item.other_user?.username}
                </Text>
                {item.other_user?.is_verified && (
                  <Ionicons name="checkmark-circle" size={16} color="#1DA1F2" />
                )}
              </View>
              <Text style={[styles.timeAgo, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>
                {item.last_message_at ? getTimeAgo(item.last_message_at) : ''}
              </Text>
            </View>

            <View style={styles.messagePreview}>
              <Text
                style={[
                  styles.messageText,
                  { color: isDarkMode ? '#A0A0A0' : '#666' },
                  isUnread && { color: isDarkMode ? '#FFFFFF' : '#333', fontWeight: '600' }
                ]}
                numberOfLines={1}
              >
                {isFromUser ? 'You: ' : ''}
                {item.last_message?.content || 'Say hi!'}
              </Text>
              {isUnread && (
                <View style={styles.unreadBadge}>
                  <Text style={styles.unreadBadgeText}>{item.unread_count}</Text>
                </View>
              )}
            </View>
          </View>
        </TouchableOpacity>
    );
  };

  const renderRequest = ({ item }: { item: Conversation }) => (
    <View style={[
      styles.requestItem,
      {
        backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
        borderBottomColor: isDarkMode ? '#3A3A3A' : '#F0F0F0'
      }
    ]}>
      <View style={styles.requestHeader}>
        <View style={styles.avatar}>
          {item.other_user?.avatar_url ? (
            <Image
              source={{ uri: item.other_user.avatar_url }}
              style={styles.avatarImage}
            />
          ) : (
            <Text style={styles.avatarText}>
              {item.other_user?.username?.charAt(0).toUpperCase() || '?'}
            </Text>
          )}
        </View>

        <View style={styles.requestContent}>
          <View style={styles.usernameContainer}>
            <Text style={[styles.username, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
              {item.other_user?.username}
            </Text>
            {item.other_user?.is_verified && (
              <Ionicons name="checkmark-circle" size={16} color="#1DA1F2" />
            )}
          </View>
          <Text style={[styles.messageText, { color: isDarkMode ? '#A0A0A0' : '#666' }]} numberOfLines={2}>
            {item.last_message?.content || 'Sent you a message'}
          </Text>
        </View>
      </View>

      <View style={styles.requestActions}>
        <TouchableOpacity
          style={[styles.requestButton, styles.acceptButton]}
          onPress={() => handleAcceptRequest(item.id)}
        >
          <Text style={styles.acceptButtonText}>Accept</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[
            styles.requestButton,
            styles.declineButton,
            { backgroundColor: isDarkMode ? '#3A3A3A' : '#F0F0F0' }
          ]}
          onPress={() => handleDeclineRequest(item.id)}
        >
          <Text style={[styles.declineButtonText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>Decline</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const displayList = useMemo(() => 
    activeTab === 'messages' ? conversations : requests, 
    [activeTab, conversations, requests]
  );

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={[styles.backIcon, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>←</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Messages</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Tabs */}
      <View style={[
        styles.tabsContainer,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderBottomColor: isDarkMode ? '#3A3A3A' : '#E0E0E0'
        }
      ]}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'messages' && styles.activeTab]}
          onPress={() => setActiveTab('messages')}
        >
          <Text
            style={[
              styles.tabText,
              { color: isDarkMode ? '#A0A0A0' : '#999' },
              activeTab === 'messages' && styles.activeTabText
            ]}
          >
            Messages
          </Text>
          {totalUnreadCount > 0 && activeTab === 'messages' && (
            <View style={styles.tabBadge}>
              <Text style={styles.tabBadgeText}>{totalUnreadCount}</Text>
            </View>
          )}
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.tab, activeTab === 'requests' && styles.activeTab]}
          onPress={() => setActiveTab('requests')}
        >
          <Text
            style={[
              styles.tabText,
              { color: isDarkMode ? '#A0A0A0' : '#999' },
              activeTab === 'requests' && styles.activeTabText
            ]}
          >
            Requests
          </Text>
          {requests.length > 0 && (
            <View style={styles.tabBadge}>
              <Text style={styles.tabBadgeText}>{requests.length}</Text>
            </View>
          )}
        </TouchableOpacity>
      </View>

      {/* List */}
      {isLoading && !refreshing ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={[styles.loadingText, { color: isDarkMode ? '#E0E0E0' : '#666' }]}>
            Loading messages...
          </Text>
        </View>
      ) : (
        <FlatList
          data={displayList}
          renderItem={activeTab === 'messages' ? renderConversation : renderRequest}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor="#FF6B9D"
              colors={['#FF6B9D']}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon={activeTab === 'messages' ? '💬' : '📬'}
              title={
                activeTab === 'messages'
                  ? 'No messages yet'
                  : 'No message requests'
              }
              description={
                activeTab === 'messages'
                  ? 'Start a conversation with your friends!'
                  : 'When someone who is not your friend messages you, it will appear here'
              }
              style={styles.emptyStateContainer}
            />
          }
        />
      )}
    </View>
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
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  placeholder: {
    width: 40,
  },
  tabsContainer: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  tab: {
    flex: 1,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 6,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTab: {
    borderBottomColor: '#FF6B9D',
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#999',
  },
  activeTabText: {
    color: '#FF6B9D',
  },
  tabBadge: {
    backgroundColor: '#FF6B9D',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  tabBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  listContent: {
    flexGrow: 1,
  },
  conversationItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarText: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  conversationContent: {
    flex: 1,
  },
  conversationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  usernameContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  username: {
    fontSize: 16,
    fontWeight: '500',
    color: '#333',
  },
  unreadUsername: {
    fontWeight: '700',
  },
  timeAgo: {
    fontSize: 13,
    color: '#999',
  },
  messagePreview: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  messageText: {
    fontSize: 14,
    color: '#666',
    flex: 1,
  },
  unreadMessageText: {
    fontWeight: '600',
    color: '#333',
  },
  unreadBadge: {
    backgroundColor: '#FF6B9D',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
    marginLeft: 8,
  },
  unreadBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  requestItem: {
    backgroundColor: '#fff',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  requestHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  requestContent: {
    flex: 1,
  },
  requestActions: {
    flexDirection: 'row',
    gap: 12,
  },
  requestButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  acceptButton: {
    backgroundColor: '#FF6B9D',
  },
  acceptButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  declineButton: {
    backgroundColor: '#F0F0F0',
  },
  declineButtonText: {
    color: '#666',
    fontSize: 15,
    fontWeight: '600',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  emptyStateContainer: {
    minHeight: 400,
  },
  swipeableDeleteContainer: {
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  deleteAction: {
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    height: '100%',
  },
});
