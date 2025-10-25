import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  FlatList,
  Dimensions,
  useColorScheme,
  ViewToken,
} from 'react-native';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Avatar } from '../../components/Avatar';
import {
  getVideoRepliesForBlip,
  markVideoReplyAsRead,
  markAllRepliesAsRead,
  likeVideoReply,
  unlikeVideoReply,
  deleteVideoReply,
  reportVideoReply,
} from '../../lib/services/video-replies';
import { generateSignedUrl, extractFilePath } from '../../lib/services/storage';
import { VideoReply } from '../../types/video-reply';
import { logger } from '../../lib/utils/logger';
import { formatBlipTime } from '../../lib/utils/time';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface VideoItem {
  id: string;
  videoUrl: string;
  type: 'original' | 'reply';
  reply?: VideoReply;
}

export default function VideoReplyViewerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  // Extract params
  const blipId = params.blipId as string;
  const blipVideoUrl = params.blipVideoUrl as string;

  // State
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [videoItems, setVideoItems] = useState<VideoItem[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [signedUrls, setSignedUrls] = useState<Map<string, string>>(new Map());

  // Refs
  const flatListRef = useRef<FlatList>(null);
  const videoRefs = useRef<Map<string, Video>>(new Map());
  const viewabilityConfig = useRef({
    viewAreaCoveragePercentThreshold: 50,
  });

  // Load video replies on mount
  useEffect(() => {
    loadVideoReplies();

    // Mark all replies as read when closing
    return () => {
      markAllRepliesAsRead(blipId).catch((err) => {
        logger.error('Error marking all replies as read:', err);
      });
    };
  }, [blipId]);

  const loadVideoReplies = async () => {
    try {
      setLoading(true);
      setError(null);

      logger.log('[VideoReplyViewer] Loading replies for blip:', blipId);

      // Fetch all video replies
      const replies = await getVideoRepliesForBlip(blipId);

      logger.log(`[VideoReplyViewer] Loaded ${replies.length} replies`);

      // Build video items array (original blip first, then replies newest to oldest)
      const items: VideoItem[] = [
        {
          id: 'original',
          videoUrl: blipVideoUrl,
          type: 'original',
        },
        ...replies.map((reply) => ({
          id: reply.id,
          videoUrl: reply.video_url,
          type: 'reply' as const,
          reply,
        })),
      ];

      setVideoItems(items);

      // Generate signed URLs for all videos
      await generateSignedUrls(items);

      setLoading(false);
    } catch (err) {
      logger.error('[VideoReplyViewer] Error loading replies:', err);
      setError('Failed to load video replies. Please try again.');
      setLoading(false);
    }
  };

  const generateSignedUrls = async (items: VideoItem[]) => {
    const urlMap = new Map<string, string>();

    for (const item of items) {
      try {
        const filePath = extractFilePath(item.videoUrl);
        const signed = await generateSignedUrl(filePath, 3600); // 1 hour expiry
        urlMap.set(item.id, signed);
        logger.log(`[VideoReplyViewer] Generated signed URL for ${item.id}`);
      } catch (error) {
        logger.error(`[VideoReplyViewer] Error generating signed URL for ${item.id}:`, error);
        // Fallback to original URL
        urlMap.set(item.id, item.videoUrl);
      }
    }

    setSignedUrls(urlMap);
  };

  // Handle viewability change (when user swipes to new video)
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    if (viewableItems.length > 0) {
      const visibleItem = viewableItems[0];
      const index = visibleItem.index ?? 0;
      setCurrentIndex(index);

      // Pause all videos except the current one
      videoRefs.current.forEach((video, key) => {
        if (key !== videoItems[index]?.id) {
          video.pauseAsync().catch(() => {});
        }
      });

      // Play current video
      const currentVideo = videoRefs.current.get(videoItems[index]?.id);
      if (currentVideo) {
        currentVideo.playAsync().catch(() => {});
      }

      // Mark reply as read
      const item = videoItems[index];
      if (item?.type === 'reply' && item.reply && !item.reply.is_read) {
        markVideoReplyAsRead(item.reply.id).catch((err) => {
          logger.error('Error marking reply as read:', err);
        });

        // Update local state
        setVideoItems((prev) =>
          prev.map((v) =>
            v.id === item.id && v.reply
              ? { ...v, reply: { ...v.reply, is_read: true } }
              : v
          )
        );
      }
    }
  }).current;

  // Handle like/unlike
  const handleToggleLike = async () => {
    const item = videoItems[currentIndex];
    if (!item || item.type !== 'reply' || !item.reply) return;

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (error) {
      // Haptics may not be available
    }

    const reply = item.reply;
    const wasLiked = reply.hasLiked;

    // Optimistic update
    setVideoItems((prev) =>
      prev.map((v) =>
        v.id === item.id && v.reply
          ? {
              ...v,
              reply: {
                ...v.reply,
                hasLiked: !wasLiked,
                likes_count: wasLiked ? v.reply.likes_count - 1 : v.reply.likes_count + 1,
              },
            }
          : v
      )
    );

    try {
      if (wasLiked) {
        await unlikeVideoReply(reply.id);
      } else {
        await likeVideoReply(reply.id);
      }
    } catch (error) {
      logger.error('Error toggling like:', error);
      // Rollback on error
      setVideoItems((prev) =>
        prev.map((v) =>
          v.id === item.id && v.reply
            ? {
                ...v,
                reply: {
                  ...v.reply,
                  hasLiked: wasLiked,
                  likes_count: wasLiked ? v.reply.likes_count + 1 : v.reply.likes_count - 1,
                },
              }
            : v
        )
      );
      Alert.alert('Error', 'Failed to update like. Please try again.');
    }
  };

  // Handle delete
  const handleDelete = async () => {
    const item = videoItems[currentIndex];
    if (!item || item.type !== 'reply' || !item.reply) return;

    Alert.alert(
      'Delete Video Reply',
      'Are you sure you want to delete this video reply? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            } catch (error) {
              // Haptics may not be available
            }

            try {
              const success = await deleteVideoReply(item.reply!.id);

              if (success) {
                // Remove from local state
                setVideoItems((prev) => prev.filter((v) => v.id !== item.id));

                // Navigate to previous item or close if no items left
                if (videoItems.length <= 2) {
                  // Only original blip left, close viewer
                  router.back();
                } else if (currentIndex > 0) {
                  flatListRef.current?.scrollToIndex({
                    index: currentIndex - 1,
                    animated: false,
                  });
                }

                try {
                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch (error) {
                  // Haptics may not be available
                }
              } else {
                throw new Error('Delete failed');
              }
            } catch (error) {
              logger.error('Error deleting reply:', error);
              Alert.alert('Error', 'Failed to delete video reply. Please try again.');
            }
          },
        },
      ]
    );
  };

  // Handle report
  const handleReport = async () => {
    const item = videoItems[currentIndex];
    if (!item || item.type !== 'reply' || !item.reply) return;

    Alert.alert(
      'Report Video Reply',
      'Why are you reporting this video reply?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Inappropriate Content',
          onPress: async () => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            } catch (error) {
              // Haptics may not be available
            }

            try {
              const success = await reportVideoReply(
                item.reply!.id,
                'inappropriate',
                'Inappropriate or offensive content'
              );

              if (success) {
                Alert.alert(
                  'Report Submitted',
                  'Thank you for reporting this video reply. Our team will review it shortly.'
                );

                try {
                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch (error) {
                  // Haptics may not be available
                }
              } else {
                throw new Error('Report failed');
              }
            } catch (error) {
              logger.error('Error reporting reply:', error);
              Alert.alert('Error', 'Failed to report video reply. Please try again.');
            }
          },
        },
        {
          text: 'Spam',
          onPress: async () => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            } catch (error) {
              // Haptics may not be available
            }

            try {
              const success = await reportVideoReply(
                item.reply!.id,
                'spam',
                'Spam or unwanted content'
              );

              if (success) {
                Alert.alert(
                  'Report Submitted',
                  'Thank you for reporting this video reply. Our team will review it shortly.'
                );

                try {
                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch (error) {
                  // Haptics may not be available
                }
              } else {
                throw new Error('Report failed');
              }
            } catch (error) {
              logger.error('Error reporting reply:', error);
              Alert.alert('Error', 'Failed to report video reply. Please try again.');
            }
          },
        },
        {
          text: 'Harassment',
          onPress: async () => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            } catch (error) {
              // Haptics may not be available
            }

            try {
              const success = await reportVideoReply(
                item.reply!.id,
                'harassment',
                'Harassment or bullying'
              );

              if (success) {
                Alert.alert(
                  'Report Submitted',
                  'Thank you for reporting this video reply. Our team will review it shortly.'
                );

                try {
                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch (error) {
                  // Haptics may not be available
                }
              } else {
                throw new Error('Report failed');
              }
            } catch (error) {
              logger.error('Error reporting reply:', error);
              Alert.alert('Error', 'Failed to report video reply. Please try again.');
            }
          },
        },
        {
          text: 'Other',
          onPress: async () => {
            try {
              await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            } catch (error) {
              // Haptics may not be available
            }

            try {
              const success = await reportVideoReply(
                item.reply!.id,
                'other',
                'Other violation'
              );

              if (success) {
                Alert.alert(
                  'Report Submitted',
                  'Thank you for reporting this video reply. Our team will review it shortly.'
                );

                try {
                  await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                } catch (error) {
                  // Haptics may not be available
                }
              } else {
                throw new Error('Report failed');
              }
            } catch (error) {
              logger.error('Error reporting reply:', error);
              Alert.alert('Error', 'Failed to report video reply. Please try again.');
            }
          },
        },
      ]
    );
  };

  // Close viewer
  const handleClose = async () => {
    // Pause all videos
    videoRefs.current.forEach((video) => {
      video.pauseAsync().catch(() => {});
    });

    // Mark all as read before closing
    try {
      await markAllRepliesAsRead(blipId);
    } catch (error) {
      logger.error('Error marking all replies as read:', error);
    }

    router.back();
  };

  // Render video item
  const renderVideoItem = ({ item, index }: { item: VideoItem; index: number }) => {
    const signedUrl = signedUrls.get(item.id);

    return (
      <View style={styles.videoContainer}>
        {signedUrl ? (
          <Video
            ref={(ref) => {
              if (ref) {
                videoRefs.current.set(item.id, ref);
              }
            }}
            source={{ uri: signedUrl }}
            style={styles.video}
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay={index === currentIndex}
            isLooping
            useNativeControls
            onPlaybackStatusUpdate={(status: AVPlaybackStatus) => {
              // Handle video errors
              if (status.isLoaded === false && 'error' in status) {
                logger.error('Video playback error:', status.error);
              }
            }}
          />
        ) : (
          <View style={styles.loadingContainer}>
            <ActivityIndicator size="large" color="#FF6B9D" />
            <Text style={styles.loadingText}>Loading video...</Text>
          </View>
        )}

        {/* Reply information overlay */}
        {item.type === 'reply' && item.reply && (
          <View style={styles.replyInfoOverlay}>
            {/* Replier info (bottom-left) */}
            <View style={styles.replierInfo}>
              <Avatar
                uri={item.reply.replier?.avatar_url ?? undefined}
                name={item.reply.replier?.username}
                size={40}
              />
              <View style={styles.replierDetails}>
                <Text style={styles.replierUsername}>
                  @{item.reply.replier?.username}
                </Text>
                <Text style={styles.replyTimestamp}>
                  {formatBlipTime(item.reply.created_at)}
                </Text>
              </View>
            </View>

            {/* Action buttons (bottom-right) */}
            <View style={styles.actionButtons}>
              {/* Like button */}
              <TouchableOpacity
                style={styles.actionButton}
                onPress={handleToggleLike}
                activeOpacity={0.7}
              >
                <View style={styles.actionIconContainer}>
                  <Text style={styles.actionIcon}>
                    {item.reply.hasLiked ? '❤️' : '🤍'}
                  </Text>
                </View>
                <Text style={styles.actionCount}>{item.reply.likes_count}</Text>
              </TouchableOpacity>

              {/* Report button */}
              <TouchableOpacity
                style={styles.actionButton}
                onPress={handleReport}
                activeOpacity={0.7}
              >
                <View style={styles.actionIconContainer}>
                  <Ionicons name="flag" size={24} color="#fff" />
                </View>
                <Text style={styles.actionCount}>Report</Text>
              </TouchableOpacity>

              {/* Delete button */}
              <TouchableOpacity
                style={styles.actionButton}
                onPress={handleDelete}
                activeOpacity={0.7}
              >
                <View style={styles.actionIconContainer}>
                  <Ionicons name="trash" size={24} color="#fff" />
                </View>
                <Text style={styles.actionCount}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Original blip indicator */}
        {item.type === 'original' && (
          <View style={styles.originalBadge}>
            <Text style={styles.originalBadgeText}>Original Blip</Text>
          </View>
        )}
      </View>
    );
  };

  // Loading state
  if (loading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color="#FF6B9D" />
        <Text style={styles.loadingText}>Loading video replies...</Text>
      </View>
    );
  }

  // Error state
  if (error) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Ionicons name="alert-circle" size={64} color="#FF6B9D" />
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity style={styles.retryButton} onPress={loadVideoReplies}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Empty state (no replies)
  if (videoItems.length === 1) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Ionicons name="videocam-off" size={64} color="#999" />
        <Text style={styles.emptyText}>No video replies yet</Text>
        <TouchableOpacity style={styles.closeButtonEmpty} onPress={() => router.back()}>
          <Text style={styles.closeButtonEmptyText}>Close</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Video list */}
      <FlatList
        ref={flatListRef}
        data={videoItems}
        renderItem={renderVideoItem}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        viewabilityConfig={viewabilityConfig.current}
        onViewableItemsChanged={onViewableItemsChanged}
        getItemLayout={(data, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        initialNumToRender={2}
        maxToRenderPerBatch={3}
        windowSize={5}
        removeClippedSubviews
      />

      {/* Top overlay controls */}
      <View style={styles.topOverlay}>
        {/* Close button */}
        <TouchableOpacity style={styles.closeButton} onPress={handleClose}>
          <Ionicons name="close" size={28} color="#fff" />
        </TouchableOpacity>

        {/* Position indicator */}
        <View style={styles.positionIndicator}>
          <Text style={styles.positionText}>
            {currentIndex === 0
              ? 'Original'
              : `${currentIndex} / ${videoItems.length - 1}`}
          </Text>
        </View>
      </View>

      {/* Swipe hint */}
      {currentIndex === 0 && videoItems.length > 1 && (
        <View style={styles.swipeHint}>
          <Ionicons name="chevron-forward" size={24} color="#fff" />
          <Text style={styles.swipeHintText}>Swipe to view replies</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 40,
  },
  loadingText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '500',
  },
  errorText: {
    color: '#fff',
    fontSize: 16,
    textAlign: 'center',
    marginTop: 16,
  },
  emptyText: {
    color: '#999',
    fontSize: 18,
    marginTop: 16,
  },
  retryButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 25,
    marginTop: 16,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  closeButtonEmpty: {
    backgroundColor: '#666',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 25,
    marginTop: 24,
  },
  closeButtonEmptyText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  videoContainer: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  },
  video: {
    flex: 1,
    backgroundColor: '#000',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#000',
    gap: 12,
  },
  topOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: 60,
    paddingHorizontal: 20,
    paddingBottom: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    pointerEvents: 'box-none',
  },
  closeButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    pointerEvents: 'auto',
  },
  positionIndicator: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    pointerEvents: 'auto',
  },
  positionText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  replyInfoOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    paddingBottom: 40,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    pointerEvents: 'box-none',
  },
  replierInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
    pointerEvents: 'auto',
  },
  replierDetails: {
    gap: 4,
    flex: 1,
  },
  replierUsername: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  replyTimestamp: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 13,
    fontWeight: '500',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  actionButtons: {
    gap: 20,
    alignItems: 'center',
    pointerEvents: 'auto',
  },
  actionButton: {
    alignItems: 'center',
    gap: 6,
  },
  actionIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  actionIcon: {
    fontSize: 28,
  },
  actionCount: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '700',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  originalBadge: {
    position: 'absolute',
    top: 120,
    alignSelf: 'center',
    backgroundColor: 'rgba(33, 150, 243, 0.9)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  originalBadgeText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  swipeHint: {
    position: 'absolute',
    right: 20,
    bottom: SCREEN_HEIGHT / 2 - 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 20,
    opacity: 0.8,
  },
  swipeHintText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});
