import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Dimensions,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Platform,
  Image,
} from 'react-native';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  runOnJS,
  FadeIn,
  FadeOut,
  type SharedValue,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  getNearbyAnnouncements,
  toggleAnnouncementLike,
  reportAnnouncement,
  followUser,
  deleteAnnouncement,
  Announcement,
} from '@/lib/services/announcements';
import { colors, spacing, typography, borderRadius } from '@/lib/constants/theme';
import { logger } from '@/lib/utils/logger';
import StoryRingAvatar from '@/components/StoryRingAvatar';
import { useRouter } from 'expo-router';
import { supabase } from '@/lib/supabase';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// Helper function to format timestamp as relative time
function formatTimeAgo(timestamp: string): string {
  const now = new Date();
  const then = new Date(timestamp);
  const diffMs = now.getTime() - then.getTime();
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) {
    return 'just now';
  } else if (diffMins < 60) {
    return `${diffMins}m ago`;
  } else if (diffHours < 24) {
    return `${diffHours}h ago`;
  } else if (diffDays < 7) {
    return `${diffDays}d ago`;
  } else {
    // Show actual date for older posts
    return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  }
}

export default function ExploreScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [showSwipeHint, setShowSwipeHint] = useState(true);
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [deletingAnnouncementId, setDeletingAnnouncementId] = useState<string | null>(null);

  const flatListRef = useRef<FlatList>(null);
  const videoRefs = useRef<Map<string, Video>>(new Map());

  // Shared values for swipe hint animation
  const hintOpacity = useSharedValue(1);

  useEffect(() => {
    loadLocationAndAnnouncements();

    // Hide swipe hint after 3 seconds
    const timer = setTimeout(() => {
      hintOpacity.value = withTiming(0, { duration: 500 }, () => {
        runOnJS(setShowSwipeHint)(false);
      });
    }, 3000);

    return () => clearTimeout(timer);
  }, []);

  const loadLocationAndAnnouncements = async () => {
    try {
      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        setCurrentUserId(user.id);
      }

      // Request location permission
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission denied', 'Location permission is required to view nearby videos.');
        setLoading(false);
        return;
      }

      // Get current location
      const location = await Location.getCurrentPositionAsync({});
      const coords = {
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      };
      setUserLocation(coords);

      // Fetch announcements
      const data = await getNearbyAnnouncements(coords.latitude, coords.longitude, 20, 0);
      setAnnouncements(data);
      setLoading(false);
    } catch (error) {
      logger.error('Error loading announcements:', error);
      setLoading(false);
      Alert.alert('Error', 'Failed to load videos. Please try again.');
    }
  };

  const loadMoreAnnouncements = async () => {
    if (loadingMore || !userLocation) return;

    try {
      setLoadingMore(true);
      const data = await getNearbyAnnouncements(
        userLocation.latitude,
        userLocation.longitude,
        10, // Reduced batch size for faster loading
        announcements.length
      );
      
      if (data.length > 0) {
        setAnnouncements(prev => [...prev, ...data]);
      }
    } catch (error) {
      logger.error('Error loading more announcements:', error);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleLike = async (announcement: Announcement, index: number) => {
    try {
      // Haptic feedback
      if (Platform.OS === 'ios') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      }

      const isLiked = await toggleAnnouncementLike(announcement.id);

      // Update local state
      setAnnouncements(prev =>
        prev.map((item, i) =>
          i === index ? { ...item, is_liked: isLiked } : item
        )
      );
    } catch (error) {
      logger.error('Error toggling like:', error);
      Alert.alert('Error', 'Failed to like video.');
    }
  };

  const handleReport = async (announcement: Announcement) => {
    Alert.alert(
      'Report Video',
      'Why are you reporting this video?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Inappropriate Content',
          onPress: async () => {
            try {
              await reportAnnouncement(announcement.id, 'inappropriate_content');
              Alert.alert('Success', 'Video reported successfully.');
            } catch (error) {
              logger.error('Error reporting video:', error);
              Alert.alert('Error', 'Failed to report video.');
            }
          },
        },
        {
          text: 'Spam',
          onPress: async () => {
            try {
              await reportAnnouncement(announcement.id, 'spam');
              Alert.alert('Success', 'Video reported successfully.');
            } catch (error) {
              logger.error('Error reporting video:', error);
              Alert.alert('Error', 'Failed to report video.');
            }
          },
        },
        {
          text: 'Other',
          onPress: () => {
            // Show text input prompt for custom reason
            Alert.prompt(
              'Report Details',
              'Please describe why you are reporting this video:',
              [
                {
                  text: 'Cancel',
                  style: 'cancel',
                },
                {
                  text: 'Submit',
                  onPress: async (description) => {
                    try {
                      if (!description || description.trim() === '') {
                        Alert.alert('Error', 'Please provide a description.');
                        return;
                      }
                      await reportAnnouncement(announcement.id, 'other', description.trim());
                      Alert.alert('Success', 'Video reported successfully.');
                    } catch (error) {
                      logger.error('Error reporting video:', error);
                      Alert.alert('Error', 'Failed to report video.');
                    }
                  },
                },
              ],
              'plain-text'
            );
          },
        },
      ],
      { cancelable: true }
    );
  };

  const handleDelete = async (announcement: Announcement, index: number) => {
    // Haptic feedback on tap
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }

    Alert.alert(
      'Delete this announcement?',
      "You'll be able to post a new one immediately.",
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // Light haptic feedback on cancel
            if (Platform.OS === 'ios') {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }
          },
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              // Set loading state
              setDeletingAnnouncementId(announcement.id);

              // Delete announcement
              await deleteAnnouncement(announcement.id);

              // Success haptic feedback
              if (Platform.OS === 'ios') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              }

              // Remove from local state
              setAnnouncements(prev => {
                const newAnnouncements = prev.filter(item => item.id !== announcement.id);

                // If this was the last announcement, return empty array
                if (newAnnouncements.length === 0) {
                  return [];
                }

                // If we're not at the last item, stay at current index
                // If we're at the last item, move to the previous one
                if (index >= newAnnouncements.length) {
                  setCurrentIndex(newAnnouncements.length - 1);
                }

                return newAnnouncements;
              });

              // Clear loading state
              setDeletingAnnouncementId(null);

              // Show success message
              Alert.alert('Success', 'Announcement deleted successfully.');
            } catch (error) {
              // Error haptic feedback
              if (Platform.OS === 'ios') {
                Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
              }

              logger.error('Error deleting announcement:', error);
              setDeletingAnnouncementId(null);
              Alert.alert('Error', 'Failed to delete announcement. Please try again.');
            }
          },
        },
      ],
      { cancelable: true }
    );
  };

  const handleFollow = async (announcement: Announcement, index: number) => {
    if (announcement.is_following) return; // Already following

    try {
      // Haptic feedback
      if (Platform.OS === 'ios') {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }

      await followUser(announcement.user_id);

      // Update local state
      setAnnouncements(prev =>
        prev.map((item, i) =>
          i === index ? { ...item, is_following: true } : item
        )
      );
    } catch (error) {
      logger.error('Error following user:', error);
      Alert.alert('Error', 'Failed to follow user.');
    }
  };

  const handleViewableItemsChanged = useCallback(({ viewableItems }: any) => {
    if (viewableItems.length > 0) {
      const newIndex = viewableItems[0].index || 0;
      setCurrentIndex(newIndex);

      // Pause all videos except the current one and adjacent ones
      videoRefs.current.forEach((video, key) => {
        const videoIndex = announcements.findIndex(a => a.id === key);
        // Keep current and adjacent videos (for smooth scrolling)
        const isAdjacent = Math.abs(videoIndex - newIndex) <= 1;
        
        if (videoIndex === newIndex) {
          video.playAsync().catch(err => logger.error('Error playing video:', err));
        } else if (!isAdjacent) {
          // Pause videos that are not adjacent to save memory
          video.pauseAsync().catch(err => logger.error('Error pausing video:', err));
        }
      });
    }
  }, [announcements]);

  const viewabilityConfig = useRef({
    itemVisiblePercentThreshold: 80,
  }).current;

  const renderVideoItem = ({ item, index }: { item: Announcement; index: number }) => (
    <VideoItem
      announcement={item}
      index={index}
      isActive={index === currentIndex}
      onLike={handleLike}
      onReport={handleReport}
      onDelete={handleDelete}
      onFollow={handleFollow}
      videoRef={(ref) => {
        if (ref) {
          videoRefs.current.set(item.id, ref);
        }
      }}
      showSwipeHint={showSwipeHint && index === 0}
      hintOpacity={hintOpacity}
      currentUserId={currentUserId}
      isDeleting={deletingAnnouncementId === item.id}
    />
  );

  const handleEndReached = () => {
    if (announcements.length >= 20 && !loadingMore) {
      loadMoreAnnouncements();
    }
  };

  if (loading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={styles.loadingText}>Loading videos...</Text>
      </View>
    );
  }

  if (announcements.length === 0) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        {/* Back button */}
        <TouchableOpacity
          style={[styles.backButton, { position: 'absolute', top: insets.top + spacing.md, left: spacing.md }]}
          onPress={() => {
            if (Platform.OS === 'ios') {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            }
            router.back();
          }}
          activeOpacity={0.7}
        >
          <Ionicons name="arrow-back" size={28} color={colors.white} />
        </TouchableOpacity>

        <Ionicons name="videocam-off-outline" size={80} color={colors.white} />
        <Text style={styles.emptyTitle}>No videos nearby</Text>
        <Text style={styles.emptyDescription}>
          Check back later for videos from people in your area.
        </Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={announcements}
        renderItem={renderVideoItem}
        keyExtractor={(item) => item.id}
        pagingEnabled
        showsVerticalScrollIndicator={false}
        snapToInterval={SCREEN_HEIGHT}
        snapToAlignment="start"
        decelerationRate="fast"
        onViewableItemsChanged={handleViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        onEndReached={handleEndReached}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          loadingMore ? (
            <View style={styles.footerLoader}>
              <ActivityIndicator size="small" color={colors.white} />
            </View>
          ) : null
        }
      />
    </GestureHandlerRootView>
  );
}

interface VideoItemProps {
  announcement: Announcement;
  index: number;
  isActive: boolean;
  onLike: (announcement: Announcement, index: number) => void;
  onReport: (announcement: Announcement) => void;
  onDelete: (announcement: Announcement, index: number) => void;
  onFollow: (announcement: Announcement, index: number) => void;
  videoRef: (ref: Video | null) => void;
  showSwipeHint: boolean;
  hintOpacity: SharedValue<number>;
  currentUserId: string | null;
  isDeleting: boolean;
}

function VideoItem({
  announcement,
  index,
  isActive,
  onLike,
  onReport,
  onDelete,
  onFollow,
  videoRef,
  showSwipeHint,
  hintOpacity,
  currentUserId,
  isDeleting,
}: VideoItemProps) {
  const [status, setStatus] = useState<AVPlaybackStatus | null>(null);
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const localVideoRef = useRef<Video>(null);

  useEffect(() => {
    if (localVideoRef.current) {
      videoRef(localVideoRef.current);
    }
  }, []);

  useEffect(() => {
    if (isActive && localVideoRef.current) {
      localVideoRef.current.playAsync();
    } else if (localVideoRef.current) {
      localVideoRef.current.pauseAsync();
    }
  }, [isActive]);

  const handlePlaybackStatusUpdate = (playbackStatus: AVPlaybackStatus) => {
    setStatus(playbackStatus);

    // Loop video when it ends
    if (playbackStatus.isLoaded && playbackStatus.didJustFinish) {
      localVideoRef.current?.replayAsync();
    }
  };

  const handleBackPress = () => {
    // Haptic feedback
    if (Platform.OS === 'ios') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    router.back();
  };

  const hintAnimatedStyle = useAnimatedStyle(() => {
    return {
      opacity: hintOpacity.value,
    };
  });

  return (
    <View style={styles.videoContainer}>
      {/* Video */}
      <Video
        ref={localVideoRef}
        source={{ uri: announcement.video_url }}
        style={styles.video}
        resizeMode={ResizeMode.COVER}
        shouldPlay={isActive}
        isLooping
        onPlaybackStatusUpdate={handlePlaybackStatusUpdate}
      />

      {/* Gradient overlay for better text readability */}
      <View style={styles.gradientOverlay} />

      {/* Back button - Top left corner */}
      <TouchableOpacity
        style={[styles.backButton, { top: insets.top + spacing.md }]}
        onPress={handleBackPress}
        activeOpacity={0.7}
      >
        <Ionicons name="arrow-back" size={28} color={colors.white} />
      </TouchableOpacity>

      {/* Bottom overlay - Avatar, Username, Follow button in a row */}
      <View style={[styles.bottomOverlay, { bottom: insets.bottom + 20 }]}>
        <View style={styles.userInfoRow}>
          <TouchableOpacity
            onPress={() => {
              if (Platform.OS === 'ios') {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              }
              // Pause video before navigating
              localVideoRef.current?.pauseAsync();
              router.push({
                pathname: '/profile/[userId]',
                params: { userId: announcement.user.id }
              });
            }}
            activeOpacity={0.8}
          >
            <StoryRingAvatar
              userId={announcement.user.id}
              avatarUrl={announcement.user.avatar_url}
              size={50}
              ringThickness={2.5}
              ringGap={2}
              onPress={() => {
                // Pause video before navigating
                localVideoRef.current?.pauseAsync();
                router.push({
                  pathname: '/profile/[userId]',
                  params: { userId: announcement.user.id }
                });
              }}
            />
          </TouchableOpacity>

          <View style={styles.usernameContainer}>
            <TouchableOpacity
              onPress={() => {
                if (Platform.OS === 'ios') {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }
                // Pause video before navigating
                localVideoRef.current?.pauseAsync();
                router.push({
                  pathname: '/profile/[userId]',
                  params: { userId: announcement.user.id }
                });
              }}
              activeOpacity={0.7}
            >
              <View style={styles.usernameRow}>
                <Text style={styles.username} numberOfLines={1}>
                  {announcement.user.username}
                </Text>
                {announcement.user.is_verified && (
                  <Ionicons name="checkmark-circle" size={16} color={colors.accent} style={styles.verifiedIcon} />
                )}
              </View>
            </TouchableOpacity>
            {/* Timestamp */}
            <Text style={styles.timestamp}>
              {formatTimeAgo(announcement.created_at)}
            </Text>
          </View>
        </View>
      </View>

      {/* Right side buttons */}
      <View style={[styles.rightActions, { bottom: insets.bottom + 80 }]}>
        {/* Follow button - only show for others' announcements if not following */}
        {(!currentUserId || announcement.user_id !== currentUserId) && !announcement.is_following && (
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => onFollow(announcement, index)}
            activeOpacity={0.7}
          >
            <View style={styles.followActionButton}>
              <Ionicons name="person-add" size={24} color={colors.black} />
            </View>
          </TouchableOpacity>
        )}

        {/* Delete button - only show for own announcements */}
        {currentUserId && announcement.user_id === currentUserId && (
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => onDelete(announcement, index)}
            activeOpacity={0.7}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <ActivityIndicator size="small" color={colors.white} />
            ) : (
              <Ionicons
                name="trash-outline"
                size={32}
                color={colors.error}
                style={styles.actionIcon}
              />
            )}
          </TouchableOpacity>
        )}

        {/* Like button */}
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => onLike(announcement, index)}
          activeOpacity={0.7}
        >
          <Ionicons
            name={announcement.is_liked ? 'heart' : 'heart-outline'}
            size={36}
            color={announcement.is_liked ? colors.error : colors.white}
            style={styles.actionIcon}
          />
        </TouchableOpacity>

        {/* Report button - only show for others' announcements */}
        {(!currentUserId || announcement.user_id !== currentUserId) && (
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => onReport(announcement)}
            activeOpacity={0.7}
          >
            <Ionicons name="flag-outline" size={32} color={colors.white} style={styles.actionIcon} />
          </TouchableOpacity>
        )}
      </View>

      {/* Swipe up hint (only on first video) */}
      {showSwipeHint && (
        <Animated.View style={[styles.swipeHint, hintAnimatedStyle]}>
          <Ionicons name="chevron-up" size={32} color={colors.white} />
          <Text style={styles.swipeHintText}>Swipe up for next video</Text>
        </Animated.View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.black,
  },
  centerContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.medium,
    color: colors.white,
    marginTop: spacing.md,
  },
  emptyTitle: {
    fontSize: typography.fontSize.xxl,
    fontWeight: typography.fontWeight.bold,
    color: colors.white,
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
  },
  emptyDescription: {
    fontSize: typography.fontSize.base,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: spacing.xxxl,
  },
  videoContainer: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    backgroundColor: colors.black,
  },
  video: {
    width: '100%',
    height: '100%',
  },
  gradientOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  backButton: {
    position: 'absolute',
    left: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  bottomOverlay: {
    position: 'absolute',
    left: 20,
    right: 80,
    paddingRight: spacing.md,
  },
  userInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  usernameContainer: {
    marginLeft: spacing.md,
    flex: 1,
    justifyContent: 'center',
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  username: {
    fontSize: typography.fontSize.lg,
    fontWeight: typography.fontWeight.bold,
    color: colors.white,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
    flexShrink: 1,
  },
  verifiedIcon: {
    marginLeft: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  timestamp: {
    fontSize: typography.fontSize.sm,
    fontWeight: typography.fontWeight.medium,
    color: '#FFFFFF',
    marginTop: 2,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  followActionButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.warning,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  rightActions: {
    position: 'absolute',
    right: spacing.lg,
    alignItems: 'center',
    gap: spacing.xl,
  },
  actionButton: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 50,
    height: 50,
  },
  actionIcon: {
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  swipeHint: {
    position: 'absolute',
    bottom: 120,
    left: 0,
    right: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeHintText: {
    fontSize: typography.fontSize.base,
    fontWeight: typography.fontWeight.semibold,
    color: colors.white,
    marginTop: spacing.sm,
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  footerLoader: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.black,
  },
});
