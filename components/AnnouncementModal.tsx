import React, { useEffect, useState, useRef, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Dimensions,
  ActivityIndicator,
  StatusBar,
  Platform,
  Alert,
} from 'react-native';
import { Image } from 'expo-image';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  withSpring,
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { getUserActiveAnnouncements, markAnnouncementAsViewed, deleteAnnouncement } from '../lib/services/announcements';
import { logger } from '../lib/utils/logger';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/contexts/AuthContext';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

interface AnnouncementModalProps {
  userId: string;
  visible: boolean;
  onClose: () => void;
}

interface AnnouncementData {
  id: string;
  user_id: string;
  video_url: string;
  thumbnail_url: string | null;
  created_at: string;
  has_viewed: boolean;
}

interface UserData {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
}

/**
 * AnnouncementModal Component
 *
 * Instagram-style story viewer that displays user announcements as full-screen videos.
 *
 * Features:
 * - Full-screen video playback with auto-play
 * - Progress bars for each announcement
 * - User info overlay (avatar, username)
 * - Auto-advance through multiple announcements
 * - Tap to dismiss / swipe down gesture
 * - Auto-dismiss when all videos complete
 * - Marks announcements as viewed
 */
export default function AnnouncementModal({ userId, visible, onClose }: AnnouncementModalProps) {
  const [announcements, setAnnouncements] = useState<AnnouncementData[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [userData, setUserData] = useState<UserData | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [progressValues, setProgressValues] = useState<number[]>([]);
  const [isDeleting, setIsDeleting] = useState(false);

  const videoRef = useRef<Video>(null);
  const { user } = useAuth();

  // Determine if viewing own announcement
  const isOwnAnnouncement = user?.id === userId;

  // Swipe down gesture
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(1);

  useEffect(() => {
    if (visible) {
      loadAnnouncements();
      // Reset on open
      setCurrentIndex(0);
      setIsPaused(false);
      translateY.value = 0;
      opacity.value = 1;
    } else {
      // Reset video when modal closes
      videoRef.current?.stopAsync();
    }
  }, [visible, userId]);

  const loadAnnouncements = async () => {
    try {
      setLoading(true);

      // Fetch announcements
      const data = await getUserActiveAnnouncements(userId);

      if (data.length === 0) {
        // No announcements, close modal
        onClose();
        return;
      }

      setAnnouncements(data);

      // Initialize progress values
      setProgressValues(new Array(data.length).fill(0));

      // Fetch user data
      const { data: user } = await supabase
        .from('users')
        .select('username, display_name, avatar_url, is_verified')
        .eq('id', userId)
        .single();

      if (user) {
        setUserData(user);
      }

    } catch (error) {
      logger.error('Error loading announcements:', error);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const handleVideoLoad = async () => {
    try {
      const video = videoRef.current;
      if (!video) return;

      // Reset progress for current video
      setProgressValues(prev => {
        const newProgress = [...prev];
        newProgress[currentIndex] = 0;
        return newProgress;
      });

      // Start playing
      await video.playAsync();

    } catch (error) {
      logger.error('Error playing video:', error);
    }
  };

  const handlePlaybackStatusUpdate = useCallback((status: AVPlaybackStatus) => {
    if (!status.isLoaded) return;

    // Update progress
    if (status.durationMillis && status.positionMillis) {
      const progress = status.positionMillis / status.durationMillis;

      // Update progress
      setProgressValues(prev => {
        const newProgress = [...prev];
        newProgress[currentIndex] = progress;
        return newProgress;
      });

      // Check if video finished
      if (status.didJustFinish) {
        handleVideoFinish();
      }
    }
  }, [currentIndex, announcements]);

  const handleVideoFinish = async () => {
    // Mark as viewed
    try {
      await markAnnouncementAsViewed(announcements[currentIndex].id);
    } catch (error) {
      logger.error('Error marking announcement as viewed:', error);
    }

    // Move to next or close
    if (currentIndex < announcements.length - 1) {
      // Go to next announcement
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      setCurrentIndex(prev => prev + 1);
    } else {
      // All done, close modal
      handleClose();
    }
  };

  const handleTapToDismiss = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    handleClose();
  };

  const handleClose = () => {
    // Animate out
    translateY.value = withSpring(SCREEN_HEIGHT, {}, () => {
      runOnJS(onClose)();
    });
    opacity.value = withTiming(0, { duration: 200 });
  };

  const handleDeletePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    Alert.alert(
      'Delete Announcement?',
      "This announcement will be permanently deleted and you'll be able to post a new one immediately.",
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          },
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: handleDelete,
        },
      ],
      { cancelable: true }
    );
  };

  const handleDelete = async () => {
    if (!announcements[currentIndex]) return;

    try {
      setIsDeleting(true);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

      await deleteAnnouncement(announcements[currentIndex].id);

      // Success feedback
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      // Close modal after successful deletion
      handleClose();
    } catch (error) {
      logger.error('Error deleting announcement:', error);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);

      Alert.alert(
        'Error',
        'Failed to delete announcement. Please try again.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsDeleting(false);
    }
  };

  // Swipe down gesture to dismiss
  const panGesture = Gesture.Pan()
    .onUpdate((event) => {
      if (event.translationY > 0) {
        translateY.value = event.translationY;
        opacity.value = Math.max(0, 1 - event.translationY / SCREEN_HEIGHT);
      }
    })
    .onEnd((event) => {
      if (event.translationY > SCREEN_HEIGHT * 0.3 || event.velocityY > 500) {
        // Dismiss
        runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Medium);
        translateY.value = withSpring(SCREEN_HEIGHT, {}, () => {
          runOnJS(onClose)();
        });
        opacity.value = withTiming(0, { duration: 200 });
      } else {
        // Snap back
        translateY.value = withSpring(0);
        opacity.value = withTiming(1, { duration: 200 });
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={handleClose}
    >
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />

      <GestureHandlerRootView style={{ flex: 1 }}>
        <GestureDetector gesture={panGesture}>
          <Animated.View style={[styles.container, animatedStyle]}>
          {/* Background */}
          <View style={styles.background} />

          {loading ? (
            <ActivityIndicator size="large" color="#FFF" />
          ) : (
            <>
              {/* Video */}
              {announcements[currentIndex] && (
                <Video
                  key={announcements[currentIndex].id}
                  ref={videoRef}
                  source={{ uri: announcements[currentIndex].video_url }}
                  style={styles.video}
                  resizeMode={ResizeMode.CONTAIN}
                  shouldPlay={false}
                  isLooping={false}
                  onLoad={handleVideoLoad}
                  onPlaybackStatusUpdate={handlePlaybackStatusUpdate}
                  useNativeControls={false}
                />
              )}

              {/* Tap area to dismiss */}
              <TouchableOpacity
                style={styles.tapArea}
                activeOpacity={1}
                onPress={handleTapToDismiss}
              />

              {/* Top overlay */}
              <LinearGradient
                colors={['rgba(0,0,0,0.6)', 'transparent']}
                style={styles.topGradient}
                pointerEvents="box-none"
              >
                {/* Progress bars */}
                <View style={styles.progressContainer}>
                  {announcements.map((_, index) => (
                    <View key={index} style={styles.progressBarWrapper}>
                      <View style={styles.progressBarBackground} />
                      <ProgressBar
                        progress={progressValues[index] || 0}
                        isActive={index === currentIndex}
                        isPast={index < currentIndex}
                      />
                    </View>
                  ))}
                </View>

                {/* User info */}
                <View style={styles.userInfo}>
                  {userData?.avatar_url ? (
                    <Image
                      source={{ uri: userData.avatar_url }}
                      style={styles.userAvatar}
                      contentFit="cover"
                    />
                  ) : (
                    <View style={[styles.userAvatar, styles.userAvatarPlaceholder]}>
                      <Text style={styles.userAvatarPlaceholderText}>?</Text>
                    </View>
                  )}

                  <View style={styles.userTextContainer}>
                    <View style={styles.usernameRow}>
                      <Text style={styles.username}>
                        @{userData?.username || 'unknown'}
                      </Text>
                      {userData?.is_verified && (
                        <Ionicons name="checkmark-circle" size={16} color="#5B7FFF" />
                      )}
                    </View>
                    {userData?.display_name && (
                      <Text style={styles.displayName} numberOfLines={1}>
                        {userData.display_name}
                      </Text>
                    )}
                  </View>

                  {/* Action buttons */}
                  <View style={styles.actionButtonsContainer}>
                    {/* Delete button - only show for own announcements */}
                    {isOwnAnnouncement && (
                      <TouchableOpacity
                        style={styles.deleteButton}
                        onPress={handleDeletePress}
                        disabled={isDeleting}
                        hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      >
                        {isDeleting ? (
                          <ActivityIndicator size="small" color="#FFF" />
                        ) : (
                          <Ionicons name="trash-outline" size={24} color="#FF453A" />
                        )}
                      </TouchableOpacity>
                    )}

                    {/* Close button */}
                    <TouchableOpacity
                      style={styles.closeButton}
                      onPress={handleClose}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    >
                      <Ionicons name="close" size={28} color="#FFF" />
                    </TouchableOpacity>
                  </View>
                </View>
              </LinearGradient>
            </>
          )}
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * Progress Bar Component
 * Individual progress bar for each announcement
 */
interface ProgressBarProps {
  progress: number;
  isActive: boolean;
  isPast: boolean;
}

function ProgressBar({ progress, isActive, isPast }: ProgressBarProps) {
  const width = isPast ? '100%' : isActive ? `${progress * 100}%` : '0%';

  return (
    <View style={[styles.progressBarFill, { width }]} />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'center',
    alignItems: 'center',
  },
  background: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#000',
  },
  video: {
    width: SCREEN_WIDTH,
    height: SCREEN_HEIGHT,
  },
  tapArea: {
    ...StyleSheet.absoluteFillObject,
  },
  topGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    paddingTop: Platform.OS === 'ios' ? 60 : 40,
    paddingHorizontal: 16,
    paddingBottom: 24,
  },
  progressContainer: {
    flexDirection: 'row',
    gap: 4,
    marginBottom: 16,
  },
  progressBarWrapper: {
    flex: 1,
    height: 3,
    backgroundColor: 'transparent',
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarBackground: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: 2,
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#FFF',
    borderRadius: 2,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#333',
  },
  userAvatarPlaceholder: {
    backgroundColor: '#666',
    justifyContent: 'center',
    alignItems: 'center',
  },
  userAvatarPlaceholderText: {
    color: '#FFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  userTextContainer: {
    flex: 1,
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  username: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFF',
  },
  displayName: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.7)',
    marginTop: 2,
  },
  actionButtonsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  deleteButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 69, 58, 0.15)',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 69, 58, 0.3)',
  },
  closeButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    borderRadius: 18,
  },
});
