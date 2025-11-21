import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  FlatList,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useRouter, useFocusEffect } from 'expo-router';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { logger } from '@/lib/utils/logger';
import { EmptyState } from '@/components/EmptyState';
import { VideoReplyGroupCard } from '@/components/VideoReplyGroupCard';
import { getVideoReplyGroupsForUser } from '@/lib/services/video-replies';
import { VideoReplyGroup } from '@/types/video-reply';

interface Notification {
  id: string;
  type: 'like' | 'follow' | 'friend_request' | 'upload' | 'comment' | 'comment_reply' | 'comment_like' | 'owner_engaged';
  user_id: string;
  blip_id?: string;
  comment_id?: string;
  created_at: string;
  user?: {
    username: string;
    avatar_url: string | null;
    is_verified?: boolean;
  };
  blip?: {
    thumbnail_url: string | null;
    video_url: string;
  };
  friend_request_id?: string;
  comment_content?: string;
  action_type?: 'liked' | 'replied' | 'liked_and_replied'; // For owner_engaged notifications
}

type TabType = 'notifications' | 'videoReplies';

export default function NotificationsScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const { isDarkMode } = useDarkMode();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [friendRequestCount, setFriendRequestCount] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabType>('notifications');
  const [videoReplyGroups, setVideoReplyGroups] = useState<VideoReplyGroup[]>([]);
  const [isLoadingVideoReplies, setIsLoadingVideoReplies] = useState(true);
  const [videoRepliesError, setVideoRepliesError] = useState<string | null>(null);

  // Use only useFocusEffect to avoid duplicate fetches on mount
  useFocusEffect(
    React.useCallback(() => {
      loadNotifications();
      loadFriendRequestCount();
      markNotificationsAsViewed();
      loadVideoReplyGroups();
    }, [])
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([
      loadNotifications(),
      loadFriendRequestCount(),
      loadVideoReplyGroups()
    ]);
    setRefreshing(false);
  };

  const markNotificationsAsViewed = async () => {
    if (!user) return;

    try {
      // Check if table exists first by trying to select
      const { data: existing } = await supabase
        .from('notification_views')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle();

      if (existing) {
        // Update existing record
        await supabase
          .from('notification_views')
          .update({ last_viewed_at: new Date().toISOString() })
          .eq('user_id', user.id);
      } else {
        // Insert new record
        await supabase
          .from('notification_views')
          .insert({
            user_id: user.id,
            last_viewed_at: new Date().toISOString(),
          });
      }
    } catch (error: any) {
      // Silently fail if table doesn't exist yet
      if (error?.code !== '42P01') {
        logger.error('Error marking notifications as viewed:', error);
      }
    }
  };

  const loadFriendRequestCount = async () => {
    if (!user) return;

    const { count, error } = await supabase
      .from('friend_requests')
      .select('*', { count: 'exact', head: true })
      .eq('receiver_id', user.id)
      .eq('status', 'pending');

    if (error) {
      logger.error('Error loading friend request count:', error);
    }

    logger.log('Friend request count:', count);
    setFriendRequestCount(count || 0);
  };

  const loadNotifications = async () => {
    if (!user) return;

    try {
      setIsLoading(true);
      setLoadError(null);
      
      // Get user's blip and comment IDs first (in parallel)
      const [userBlipIds, userCommentIds] = await Promise.all([
        getUserBlipIds(),
        getUserCommentIds()
      ]);

      // Batch fetch all notification types in parallel
      const queries = [
        // Get follows
        supabase
          .from('followers')
          .select(`
            id,
            created_at,
            follower_id,
            users!followers_follower_id_fkey (username, avatar_url, is_verified)
          `)
          .eq('following_id', user.id)
          .order('created_at', { ascending: false })
          .limit(20),
      ];

      // Add likes query only if user has blips
      if (userBlipIds.length > 0) {
        queries.push(
          supabase
            .from('blip_likes')
            .select(`
              id,
              created_at,
              user_id,
              blip_id,
              users (username, avatar_url, is_verified),
              blips (thumbnail_url, video_url)
            `)
            .in('blip_id', userBlipIds)
            .order('created_at', { ascending: false })
            .limit(20)
        );

        queries.push(
          supabase
            .from('blip_comments')
            .select(`
              id,
              created_at,
              user_id,
              blip_id,
              content,
              parent_comment_id,
              users!blip_comments_user_id_fkey (username, avatar_url, is_verified),
              blips!blip_comments_blip_id_fkey (thumbnail_url, video_url)
            `)
            .in('blip_id', userBlipIds)
            .neq('user_id', user.id)
            .order('created_at', { ascending: false })
            .limit(20)
        );
      }

      // Add comment likes query only if user has comments
      if (userCommentIds.length > 0) {
        queries.push(
          supabase
            .from('blip_comment_likes')
            .select(`
              id,
              created_at,
              user_id,
              comment_id,
              users (username, avatar_url, is_verified),
              blip_comments!blip_comment_likes_comment_id_fkey (
                blip_id,
                content,
                blips!blip_comments_blip_id_fkey (thumbnail_url, video_url)
              )
            `)
            .in('comment_id', userCommentIds)
            .order('created_at', { ascending: false })
            .limit(20)
        );
      }

      // Add owner-engaged notifications query
      queries.push(
        supabase
          .from('owner_engaged_notifications')
          .select(`
            id,
            created_at,
            owner_id,
            blip_id,
            comment_id,
            action_type,
            users!owner_engaged_notifications_owner_id_fkey (username, avatar_url, is_verified),
            blips (thumbnail_url, video_url)
          `)
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(20)
      );

      // Execute all queries in parallel
      const results = await Promise.all(queries);
      
      const follows = results[0]?.data;
      let likes = null;
      let comments = null;
      let commentLikes = null;
      let ownerEngagedNotifs = null;

      let resultIndex = 1;
      if (userBlipIds.length > 0) {
        likes = results[resultIndex]?.data;
        resultIndex++;
        comments = results[resultIndex]?.data;
        resultIndex++;
      }
      
      if (userCommentIds.length > 0) {
        commentLikes = results[resultIndex]?.data;
        resultIndex++;
      }
      
      ownerEngagedNotifs = results[resultIndex]?.data;

      if (results[0]?.error) {
        logger.error('Error fetching follows:', results[0].error);
      }

      // Combine and sort notifications
      const allNotifications: Notification[] = [];

      follows?.forEach((follow: any) => {
        allNotifications.push({
          id: follow.id,
          type: 'follow',
          user_id: follow.follower_id,
          created_at: follow.created_at,
          user: follow.users,
        });
      });

      likes?.forEach((like: any) => {
        allNotifications.push({
          id: like.id,
          type: 'like',
          user_id: like.user_id,
          blip_id: like.blip_id,
          created_at: like.created_at,
          user: like.users,
          blip: like.blips,
        });
      });

      // Add comment notifications
      comments?.forEach((comment: any) => {
        allNotifications.push({
          id: comment.id,
          type: comment.parent_comment_id ? 'comment_reply' : 'comment',
          user_id: comment.user_id,
          blip_id: comment.blip_id,
          comment_id: comment.id,
          created_at: comment.created_at,
          user: comment.users,
          blip: comment.blips,
          comment_content: comment.content,
        });
      });

      // Add comment like notifications
      commentLikes?.forEach((commentLike: any) => {
        allNotifications.push({
          id: commentLike.id,
          type: 'comment_like',
          user_id: commentLike.user_id,
          blip_id: commentLike.blip_comments?.blip_id,
          comment_id: commentLike.comment_id,
          created_at: commentLike.created_at,
          user: commentLike.users,
          blip: commentLike.blip_comments?.blips,
          comment_content: commentLike.blip_comments?.content,
        });
      });

      // Add owner-engaged notifications
      ownerEngagedNotifs?.forEach((notif: any) => {
        allNotifications.push({
          id: notif.id,
          type: 'owner_engaged',
          user_id: notif.owner_id,
          blip_id: notif.blip_id,
          comment_id: notif.comment_id,
          created_at: notif.created_at,
          user: notif.users,
          blip: notif.blips,
          action_type: notif.action_type,
        });
      });

      // Sort by date only (most recent first)
      allNotifications.sort((a, b) => {
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });

      setNotifications(allNotifications);
    } catch (error) {
      logger.error('Error loading notifications:', error);
      setLoadError('Failed to load notifications. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const loadVideoReplyGroups = async () => {
    if (!user) return;

    try {
      setIsLoadingVideoReplies(true);
      setVideoRepliesError(null);

      const groups = await getVideoReplyGroupsForUser();
      setVideoReplyGroups(groups);
    } catch (error) {
      logger.error('Error loading video reply groups:', error);
      setVideoRepliesError('Failed to load video replies. Please try again.');
    } finally {
      setIsLoadingVideoReplies(false);
    }
  };

  const getUserBlipIds = async () => {
    if (!user) return [];

    const { data } = await supabase
      .from('blips')
      .select('id')
      .eq('user_id', user.id);

    return data?.map(b => b.id) || [];
  };

  const getUserCommentIds = async () => {
    if (!user) return [];

    const { data } = await supabase
      .from('blip_comments')
      .select('id')
      .eq('user_id', user.id);

    return data?.map(c => c.id) || [];
  };

  const getTimeAgo = (dateString: string) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 60) return `${diffMins}m`;
    if (diffHours < 24) return `${diffHours}h`;
    return `${diffDays}d`;
  };

  const getNotificationText = (notification: Notification) => {
    switch (notification.type) {
      case 'follow':
        return 'Starting following you.';
      case 'like':
        return 'like your blip.';
      case 'upload':
        return 'Upload new blip.';
      case 'comment':
        return `commented: "${notification.comment_content?.substring(0, 50)}${(notification.comment_content?.length || 0) > 50 ? '...' : ''}"`;
      case 'comment_reply':
        return `replied: "${notification.comment_content?.substring(0, 50)}${(notification.comment_content?.length || 0) > 50 ? '...' : ''}"`;
      case 'comment_like':
        return 'liked your comment.';
      case 'owner_engaged':
        const actionText = notification.action_type === 'liked_and_replied'
          ? 'liked and replied to'
          : notification.action_type === 'liked'
          ? 'liked'
          : 'replied to';
        return `${actionText} your comment. You can now interact with this blip from anywhere.`;
      default:
        return '';
    }
  };

  const renderTabBar = () => (
    <View style={[
      styles.tabBar,
      {
        backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
        borderBottomColor: isDarkMode ? '#3A3A3A' : '#E0E0E0',
      }
    ]}>
      <TouchableOpacity
        style={styles.tab}
        onPress={() => setActiveTab('notifications')}
        activeOpacity={0.7}
      >
        <View style={styles.tabContent}>
          <Ionicons
            name="notifications"
            size={20}
            color={activeTab === 'notifications' ? '#FF6B9D' : (isDarkMode ? '#A0A0A0' : '#999')}
          />
          <Text
            style={[
              styles.tabLabel,
              {
                color: activeTab === 'notifications' ? '#FF6B9D' : (isDarkMode ? '#A0A0A0' : '#999'),
              },
            ]}
          >
            Notifications
          </Text>
        </View>
        {activeTab === 'notifications' && <View style={styles.activeTabIndicator} />}
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.tab}
        onPress={() => setActiveTab('videoReplies')}
        activeOpacity={0.7}
      >
        <View style={styles.tabContent}>
          <Ionicons
            name="videocam"
            size={20}
            color={activeTab === 'videoReplies' ? '#FF6B9D' : (isDarkMode ? '#A0A0A0' : '#999')}
          />
          <Text
            style={[
              styles.tabLabel,
              {
                color: activeTab === 'videoReplies' ? '#FF6B9D' : (isDarkMode ? '#A0A0A0' : '#999'),
              },
            ]}
          >
            Video Replies
          </Text>
          {(() => {
            const totalUnread = videoReplyGroups.reduce((sum, group) => sum + group.unread_replies, 0);
            return totalUnread > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{totalUnread > 99 ? '99+' : totalUnread}</Text>
              </View>
            ) : null;
          })()}
        </View>
        {activeTab === 'videoReplies' && <View style={styles.activeTabIndicator} />}
      </TouchableOpacity>
    </View>
  );

  const renderVideoRepliesContent = () => {
    if (isLoadingVideoReplies && !refreshing) {
      return (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={[styles.loadingText, { color: isDarkMode ? '#E0E0E0' : '#666' }]}>
            Loading video replies...
          </Text>
        </View>
      );
    }

    if (videoRepliesError) {
      return (
        <EmptyState
          icon="⚠️"
          title="Failed to Load Video Replies"
          description={videoRepliesError}
          actionLabel="Retry"
          onActionPress={loadVideoReplyGroups}
          style={styles.emptyStateContainer}
        />
      );
    }

    return (
      <FlatList
        data={videoReplyGroups}
        renderItem={({ item }) => <VideoReplyGroupCard group={item} />}
        keyExtractor={(item) => item.blip_id}
        scrollEnabled={false}
        contentContainerStyle={styles.videoRepliesListContainer}
        ListEmptyComponent={
          <EmptyState
            icon="🎥"
            title="No video replies yet"
            description="When someone sends you a video reply to your blips, you'll see them here"
            style={styles.emptyStateContainer}
          />
        }
      />
    );
  };

  const renderNotification = ({ item }: { item: Notification }) => (
    <TouchableOpacity
      style={[
        styles.notificationItem,
        {
          backgroundColor: isDarkMode ? '#2A2A2A' : '#fff',
          borderBottomColor: isDarkMode ? '#3A3A3A' : '#F0F0F0'
        }
      ]}
      onPress={() => {
        if (item.type === 'owner_engaged' && item.blip_id && item.comment_id) {
          // Navigate to blip with remote access params
          router.push({
            pathname: '/blip/viewer',
            params: {
              blipId: item.blip_id,
              videoUrl: item.blip?.video_url,
              isRemoteAccess: 'true',
              initialCommentId: item.comment_id,
            },
          });
        } else if ((item.type === 'comment' || item.type === 'comment_reply' || item.type === 'comment_like') && item.blip_id) {
          // Comment notifications - auto-open comments section
          router.push({
            pathname: '/blip/viewer',
            params: {
              blipId: item.blip_id,
              videoUrl: item.blip?.video_url,
              openComments: 'true',
            },
          });
        } else if (item.type === 'like' && item.blip_id) {
          // Like notifications - just navigate to blip
          router.push({
            pathname: '/blip/viewer',
            params: {
              blipId: item.blip_id,
              videoUrl: item.blip?.video_url,
            },
          });
        } else if (item.type === 'follow') {
          router.push({
            pathname: '/profile/[userId]',
            params: { userId: item.user_id },
          });
        }
      }}
    >
      <View style={styles.notificationContent}>
        <View style={styles.avatar}>
          {item.user?.avatar_url ? (
            <Image source={{ uri: item.user.avatar_url }} style={styles.avatarImage} cachePolicy="memory-disk" />
          ) : (
            <Text style={styles.avatarText}>
              {item.user?.username?.charAt(0).toUpperCase() || '?'}
            </Text>
          )}
        </View>

        <View style={styles.notificationTextContainer}>
          <View style={styles.notificationTextRow}>
            <Text style={[styles.notificationText, { color: isDarkMode ? '#E0E0E0' : '#333' }]}>
              <Text style={[styles.username, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                {item.user?.username}
              </Text>
              {item.user?.is_verified && ' '}
            </Text>
            {item.user?.is_verified && (
              <Ionicons name="checkmark-circle" size={14} color="#1DA1F2" style={styles.verifiedIcon} />
            )}
            <Text style={[styles.notificationText, { color: isDarkMode ? '#E0E0E0' : '#333' }]}>
              {' '}{getNotificationText(item)}{' '}
              <Text style={[styles.timeAgo, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>
                {getTimeAgo(item.created_at)}
              </Text>
            </Text>
          </View>
        </View>

        {item.blip?.thumbnail_url && (
          <Image
            source={{ uri: item.blip.thumbnail_url }}
            style={styles.blipThumbnail}
            cachePolicy="memory-disk"
          />
        )}
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.container, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={[styles.backIcon, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>←</Text>
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>Notification</Text>
        <View style={styles.placeholder} />
      </View>

      {/* Tab Bar */}
      {renderTabBar()}

      <ScrollView
        style={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#FF6B9D"
            colors={['#FF6B9D']}
          />
        }
      >
        {activeTab === 'notifications' ? (
          <>
            {/* Friend Requests Section */}
            <TouchableOpacity
              style={[
                styles.friendRequestsCard,
                { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }
              ]}
              onPress={() => router.push('/friend-requests')}
            >
              <View style={styles.friendRequestsLeft}>
                <View style={styles.friendRequestIconContainer}>
                  <Text style={styles.friendRequestIcon}>👥</Text>
                  {friendRequestCount > 0 && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{friendRequestCount}</Text>
                    </View>
                  )}
                </View>
                <View>
                  <Text style={[styles.friendRequestsTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                    Friend Requests
                  </Text>
                  <Text style={[styles.friendRequestsSubtitle, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>
                    Accept or ignore following requests
                  </Text>
                </View>
              </View>
              <Text style={[styles.chevron, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>›</Text>
            </TouchableOpacity>

            {/* Notifications List */}
            <Text style={[styles.sectionTitle, { color: isDarkMode ? '#A0A0A0' : '#999' }]}>NOTIFICATIONS</Text>

            {isLoading && !refreshing ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#FF6B9D" />
                <Text style={[styles.loadingText, { color: isDarkMode ? '#E0E0E0' : '#666' }]}>
                  Loading notifications...
                </Text>
              </View>
            ) : loadError ? (
              <EmptyState
                icon="⚠️"
                title="Failed to Load Notifications"
                description={loadError}
                actionLabel="Retry"
                onActionPress={loadNotifications}
                style={styles.emptyStateContainer}
              />
            ) : (
              <FlatList
                data={notifications}
                renderItem={renderNotification}
                keyExtractor={(item) => item.id}
                scrollEnabled={false}
                ListEmptyComponent={
                  <EmptyState
                    icon="🔔"
                    title="No notifications yet"
                    description="When someone likes your blip or follows you, you'll see it here"
                    style={styles.emptyStateContainer}
                  />
                }
              />
            )}
          </>
        ) : (
          renderVideoRepliesContent()
        )}
      </ScrollView>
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
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  tab: {
    flex: 1,
    position: 'relative',
  },
  tabContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
    position: 'relative',
  },
  tabLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
  activeTabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 2,
    backgroundColor: '#FF6B9D',
  },
  content: {
    flex: 1,
  },
  videoRepliesContainer: {
    flex: 1,
    paddingTop: 40,
  },
  videoRepliesListContainer: {
    paddingTop: 16,
  },
  friendRequestsCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    padding: 16,
    marginHorizontal: 16,
    marginTop: 16,
    marginBottom: 8,
    borderRadius: 12,
  },
  friendRequestsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  friendRequestIconContainer: {
    position: 'relative',
  },
  friendRequestIcon: {
    fontSize: 40,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: 10,
    backgroundColor: '#FF6B9D',
    borderRadius: 10,
    minWidth: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 6,
  },
  badgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  friendRequestsTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 2,
  },
  friendRequestsSubtitle: {
    fontSize: 13,
    color: '#999',
  },
  chevron: {
    fontSize: 24,
    color: '#999',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#999',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  notificationItem: {
    backgroundColor: '#fff',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  notificationContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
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
    fontSize: 20,
    fontWeight: 'bold',
  },
  notificationTextContainer: {
    flex: 1,
  },
  notificationTextRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  notificationText: {
    fontSize: 14,
    color: '#333',
    lineHeight: 20,
  },
  username: {
    fontWeight: '600',
    color: '#333',
  },
  verifiedIcon: {
    marginLeft: 2,
    marginRight: 2,
  },
  timeAgo: {
    color: '#999',
    fontSize: 13,
  },
  blipThumbnail: {
    width: 50,
    height: 50,
    borderRadius: 8,
    marginLeft: 8,
  },
  loadingContainer: {
    paddingVertical: 60,
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  emptyStateContainer: {
    minHeight: 300,
  },
});
