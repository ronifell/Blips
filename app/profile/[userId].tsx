import React, { useEffect, useState, useRef, useMemo, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  Dimensions,
  Alert,
  ActionSheetIOS,
  Platform,
  Modal,
  ActivityIndicator,
  TextInput,
  ScrollView,
  KeyboardAvoidingView,
} from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { BlurView } from 'expo-blur';
import Constants from 'expo-constants';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { useDarkMode } from '../../lib/contexts/DarkModeContext';
import { uploadProfileImage } from '../../lib/services/storage';
import { getBlipLikes, getSavedBlipsCount, getSavedBlips } from '../../lib/services/blips';
import { getOrCreateConversation } from '../../lib/services/messages';
import { getBlipCommentCount } from '../../lib/services/comments';
import { logger } from '@/lib/utils/logger';
import { getUserCategoriesWithCounts, getUserCategoriesWithPrivacy, createCategory, updateCategory, deleteCategory, assignBlipToCategory } from '../../services/categoryService';
import { CategoryWithBlipCount } from '../../types/category';
import CategoryCard from '../../components/CategoryCard';
import CategoryCardRedesigned from '../../components/CategoryCardRedesigned';
import * as Haptics from 'expo-haptics';
import { isUserBlocked, blockUser, unblockUser, isBlockedBy } from '../../lib/services/blocks';
import { CATEGORY_COLORS, getCategoryGradient } from '../../lib/constants/categoryColors';
import StoryRingAvatar from '../../components/StoryRingAvatar';
import AnnouncementModal from '../../components/AnnouncementModal';
import { getUserActiveAnnouncement } from '../../lib/services/announcements';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2;

// Format large numbers (e.g., 1000 -> 1K)
function formatCount(count: number): string {
  if (count >= 1000000) {
    return (count / 1000000).toFixed(1) + 'M';
  }
  if (count >= 1000) {
    return (count / 1000).toFixed(1) + 'K';
  }
  return count.toString();
}

// Format date for display (e.g., "2d ago", "3w ago", "Jan 15")
function formatDate(dateString: string): string {
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return '1d';
  if (diffDays < 7) return `${diffDays}d`;
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w`;
  if (diffDays < 365) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return `${months[date.getMonth()]} ${date.getDate()}`;
  }
  return date.getFullYear().toString();
}

// BlipCard component with thumbnail preview and peak functionality (memoized to prevent re-renders)
const BlipCard = React.memo(function BlipCard({ blip, isOwnProfile }: { blip: UserBlip; isOwnProfile: boolean }) {
  const router = useRouter();
  const previewVideoRef = useRef<Video>(null);
  const [showPreview, setShowPreview] = useState(false);

  // Cleanup video when modal closes
  useEffect(() => {
    if (!showPreview && previewVideoRef.current) {
      // Unload video to free memory
      previewVideoRef.current.unloadAsync().catch(err =>
        logger.error('Error unloading video:', err)
      );
    }
  }, [showPreview]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (previewVideoRef.current) {
        previewVideoRef.current.unloadAsync().catch(err =>
          logger.error('Error unloading video on unmount:', err)
        );
      }
    };
  }, []);

  const handlePeak = async () => {
    // If it's own profile, navigate directly to full video viewer
    if (isOwnProfile) {
      router.push({
        pathname: '/blip/viewer',
        params: {
          blipId: blip.id,
          videoUrl: blip.video_url,
          userId: blip.user_id,
          username: blip.username,
          blipLatitude: String(blip.latitude),
          blipLongitude: String(blip.longitude),
          distance: '0',
          viewCount: String(blip.views_count || 0),
          createdAt: blip.created_at,
        },
      });
      return;
    }

    // For other users' profiles, show preview
    setShowPreview(true);

    // Wait for modal to appear, then play video
    setTimeout(async () => {
      if (previewVideoRef.current) {
        try {
          await previewVideoRef.current.setIsMutedAsync(true);
          await previewVideoRef.current.playFromPositionAsync(0);

          // Close after 3 seconds
          setTimeout(() => {
            setShowPreview(false);
          }, 3000);
        } catch (error) {
          logger.error('Error playing video:', error);
          setShowPreview(false);
        }
      }
    }, 100);
  };

  return (
    <>
      <TouchableOpacity
        style={styles.blipCard}
        onPress={handlePeak}
        activeOpacity={0.9}
      >
        {/* Location at top */}
        <View style={styles.blipLocation}>
          <Text style={styles.blipLocationIcon}>📍</Text>
          <Text style={styles.blipLocationText} numberOfLines={1}>
            {blip.location_name || 'Unknown'}
          </Text>
        </View>

        {/* Thumbnail preview with blur - NO VIDEO COMPONENT */}
        <View style={styles.blipThumbnail}>
          {blip.thumbnail_url ? (
            <Image
              source={{ uri: blip.thumbnail_url }}
              style={styles.thumbnail}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.thumbnailPlaceholder} />
          )}

          {/* Blur overlay - only show for other users' profiles */}
          {!isOwnProfile && (
            <BlurView intensity={80} style={styles.blurOverlay} tint="dark">
              <View style={styles.blipOverlay}>
                {blip.is_viewed ? (
                  <>
                    <Text style={styles.blipBadgeIcon}>👁️</Text>
                    <Text style={styles.blipBadgeText}>VIEWED</Text>
                  </>
                ) : (
                  <>
                    <Text style={styles.blipBadgeIcon}>▶️</Text>
                    <Text style={styles.blipBadgeText}>PEAK</Text>
                  </>
                )}
              </View>
            </BlurView>
          )}

          {/* Play icon overlay for own profile */}
          {isOwnProfile && (
            <View style={styles.playIconOverlay}>
              <Text style={styles.playIcon}>▶️</Text>
            </View>
          )}
        </View>

        {/* Stats: Likes, Comments, Views, Date in 2x2 grid */}
        <View style={styles.blipStatsContainer}>
          <View style={styles.blipStatsRow}>
            <View style={styles.blipStat}>
              <Text style={styles.blipStatIcon}>❤️</Text>
              <Text style={styles.blipStatText}>{formatCount(blip.likes_count || 0)}</Text>
            </View>
            <View style={styles.blipStat}>
              <Text style={styles.blipStatIcon}>💬</Text>
              <Text style={styles.blipStatText}>{formatCount(blip.comment_count || 0)}</Text>
            </View>
          </View>
          <View style={styles.blipStatsRow}>
            <View style={styles.blipStat}>
              <Text style={styles.blipStatIcon}>👁️</Text>
              <Text style={styles.blipStatText}>{formatCount(blip.views_count || 0)}</Text>
            </View>
            <View style={styles.blipStat}>
              <Text style={styles.blipStatIcon}>📅</Text>
              <Text style={styles.blipStatText}>{formatDate(blip.created_at)}</Text>
            </View>
          </View>
        </View>

        {blip.title && (
          <Text style={styles.blipTitle} numberOfLines={2}>
            {blip.title}
          </Text>
        )}
      </TouchableOpacity>

      {/* Full-screen preview modal - Video only loads when modal is open */}
      {showPreview && (
        <Modal
          visible={showPreview}
          transparent={false}
          animationType="fade"
          onRequestClose={() => setShowPreview(false)}
        >
          <View style={styles.previewContainer}>
            {/* Full-screen video - only mounted when modal is visible */}
            <Video
              ref={previewVideoRef}
              source={{ uri: blip.video_url }}
              style={styles.previewVideo}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay={false}
              isLooping={false}
              isMuted={true}
            />

            {/* Blur overlay on top */}
            <BlurView intensity={50} style={styles.previewBlurOverlay} tint="dark">
              <Text style={styles.previewText}>3 Second Preview</Text>
            </BlurView>
          </View>
        </Modal>
      )}
    </>
  );
});

interface UserProfile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  location?: string;
  is_verified?: boolean;
  is_private?: boolean;
}

interface UserBlip {
  id: string;
  user_id: string;
  username: string;
  video_url: string;
  thumbnail_url: string | null;
  title: string | null;
  views_count: number;
  latitude: number;
  longitude: number;
  location_name?: string;
  is_viewed?: boolean;
  likes_count?: number;
  comment_count?: number;
  created_at: string;
}

// Visibility Choice Modal Component
interface VisibilityChoiceModalProps {
  visible: boolean;
  onSelectVisibility: (visibility: 'public' | 'friends_only') => void;
  onCancel: () => void;
}

function VisibilityChoiceModal({
  visible,
  onSelectVisibility,
  onCancel
}: VisibilityChoiceModalProps) {
  const handleSelectPublic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelectVisibility('public');
  };

  const handleSelectFriends = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelectVisibility('friends_only');
  };

  const handleCancel = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onCancel();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={handleCancel}
    >
      <BlurView intensity={40} style={styles.visibilityModalOverlay}>
        <View style={styles.visibilityModalContainer}>
          {/* Header */}
          <View style={styles.visibilityModalHeader}>
            <Text style={styles.visibilityModalTitle}>Choose Visibility</Text>
            <Text style={styles.visibilityModalSubtitle}>
              Select who can see your announcement
            </Text>
          </View>

          {/* Options */}
          <View style={styles.visibilityOptionsContainer}>
            {/* Public Announcement Option */}
            <TouchableOpacity
              style={styles.visibilityOption}
              onPress={handleSelectPublic}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={['#5B7FFF', '#9D6BFF']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.visibilityOptionGradient}
              >
                <View style={styles.visibilityIconContainer}>
                  <Text style={styles.visibilityIcon}>🌍</Text>
                </View>
                <View style={styles.visibilityTextContainer}>
                  <Text style={styles.visibilityOptionTitle}>Public Announcement</Text>
                  <Text style={styles.visibilityOptionDescription}>
                    Visible to everyone for 24 hours
                  </Text>
                </View>
                <View style={styles.visibilityArrow}>
                  <Text style={styles.visibilityArrowIcon}>→</Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>

            {/* Followers Only Option */}
            <TouchableOpacity
              style={styles.visibilityOption}
              onPress={handleSelectFriends}
              activeOpacity={0.8}
            >
              <LinearGradient
                colors={['#FF6B9D', '#FFA06B']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.visibilityOptionGradient}
              >
                <View style={styles.visibilityIconContainer}>
                  <Text style={styles.visibilityIcon}>👥</Text>
                </View>
                <View style={styles.visibilityTextContainer}>
                  <Text style={styles.visibilityOptionTitle}>Followers Only</Text>
                  <Text style={styles.visibilityOptionDescription}>
                    Only your followers can see this
                  </Text>
                </View>
                <View style={styles.visibilityArrow}>
                  <Text style={styles.visibilityArrowIcon}>→</Text>
                </View>
              </LinearGradient>
            </TouchableOpacity>
          </View>

          {/* Cancel Button */}
          <TouchableOpacity
            style={styles.visibilityCancelButton}
            onPress={handleCancel}
            activeOpacity={0.7}
          >
            <Text style={styles.visibilityCancelText}>Cancel</Text>
          </TouchableOpacity>
        </View>
      </BlurView>
    </Modal>
  );
}

export default function ProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user: currentUser, isAdmin } = useAuth();
  const { isDarkMode } = useDarkMode();
  const userId = params.userId as string;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [blips, setBlips] = useState<UserBlip[]>([]);
  const [categories, setCategories] = useState<CategoryWithBlipCount[]>([]);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);
  const [savedBlipsCount, setSavedBlipsCount] = useState<number>(0);
  const [savedBlips, setSavedBlips] = useState<UserBlip[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [friendsCount, setFriendsCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [areFriends, setAreFriends] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);
  const [isProfileBlocked, setIsProfileBlocked] = useState(false); // True if profile can't be viewed due to blocking
  const [sortBy, setSortBy] = useState<'nearest' | 'furthest' | 'most_liked' | 'newest'>('newest');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Category management modal states
  const [showAddCategoryModal, setShowAddCategoryModal] = useState(false);
  const [showDeleteCategoryModal, setShowDeleteCategoryModal] = useState(false);
  const [showEditCategoryModal, setShowEditCategoryModal] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState<CategoryWithBlipCount | null>(null);
  const [categoryToEdit, setCategoryToEdit] = useState<CategoryWithBlipCount | null>(null);
  const [editCategoryName, setEditCategoryName] = useState('');
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryIcon, setNewCategoryIcon] = useState('📁');
  const [newCategoryColor, setNewCategoryColor] = useState(CATEGORY_COLORS[0].primary);
  const [customHexInput, setCustomHexInput] = useState('');

  // Report modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState<'Fake account' | 'Impersonating' | 'Inappropriate posts' | 'Other' | null>(null);
  const [reportDetails, setReportDetails] = useState('');

  // Edit display name modal state (for Android)
  const [showEditDisplayNameModal, setShowEditDisplayNameModal] = useState(false);
  const [newDisplayName, setNewDisplayName] = useState('');

  // Announcement modal state
  const [showAnnouncementModal, setShowAnnouncementModal] = useState(false);

  // Visibility choice modal state
  const [showVisibilityModal, setShowVisibilityModal] = useState(false);

  // Active announcement state (for disabling the "+" button)
  const [hasActiveAnnouncement, setHasActiveAnnouncement] = useState(false);
  const [checkingAnnouncement, setCheckingAnnouncement] = useState(false);

  // Log auth state
  useEffect(() => {
    logger.log('🔐 Current user:', currentUser?.id);
    logger.log('🆔 Requested userId:', userId);
  }, [currentUser, userId]);

  useEffect(() => {
    loadProfileData();
    getUserLocation();
  }, [userId]);

  const getUserLocation = useCallback(async () => {
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const location = await Location.getCurrentPositionAsync({});
        setUserLocation({
          latitude: location.coords.latitude,
          longitude: location.coords.longitude,
        });
      }
    } catch (error) {
      logger.error('Error getting location:', error);
    }
  }, []);

  // Check if user has an active announcement (for own profile only)
  const checkActiveAnnouncement = useCallback(async () => {
    const isOwnProfile = currentUser?.id === userId;

    if (!isOwnProfile || !currentUser) {
      return;
    }

    try {
      setCheckingAnnouncement(true);
      logger.log('[checkActiveAnnouncement] Checking for active announcement');

      const announcement = await getUserActiveAnnouncement(currentUser.id);
      const hasActive = !!announcement;

      logger.log('[checkActiveAnnouncement] Has active announcement:', hasActive);
      setHasActiveAnnouncement(hasActive);
    } catch (error) {
      logger.error('[checkActiveAnnouncement] Error:', error);
      setHasActiveAnnouncement(false);
    } finally {
      setCheckingAnnouncement(false);
    }
  }, [currentUser, userId]);

  // Check for active announcement when screen is focused
  useFocusEffect(
    useCallback(() => {
      checkActiveAnnouncement();
    }, [checkActiveAnnouncement])
  );

  const loadProfileData = useCallback(async () => {
    logger.log('🔐 Loading profile for userId:', userId);
    setIsLoading(true);
    setLoadError(null);
    setIsProfileBlocked(false);

    try {
      // Get current user
      const { data: { user: currentUser } } = await supabase.auth.getUser();

      // ONE-WAY BLOCKING: Only block if the profile owner has blocked ME
      // (If I blocked them, I should still be able to see their profile)
      if (currentUser && currentUser.id !== userId) {
        const blockedByThem = await isBlockedBy(userId);

        if (blockedByThem) {
          logger.log('🚫 Profile blocked by owner - cannot view');
          setIsProfileBlocked(true);
          setIsLoading(false);
          return;
        }
      }

      // Load user profile
      const { data: profileData, error: profileError } = await supabase
        .from('users')
        .select('*')
        .eq('id', userId)
        .single();

      if (profileError) {
        logger.error('❌ Error loading profile:', profileError);
        setLoadError('Failed to load profile. Please try again.');
        Alert.alert('Error', 'Failed to load profile. Please try again.');
        setIsLoading(false);
        return;
      }

      if (profileData) {
        logger.log('✅ Profile loaded:', profileData.username);
        setProfile(profileData);
      } else {
        logger.error('❌ No profile data returned');
        setLoadError('Profile not found.');
        Alert.alert('Error', 'Profile not found.');
        setIsLoading(false);
        return;
      }

      // Load user's blips
      const { data: blipsData, error: blipsError } = await supabase
        .from('blips')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (blipsError) {
        logger.error('❌ Error loading blips:', blipsError);
      }

      if (blipsData) {
        logger.log('✅ Loaded blips:', blipsData.length);

        // Set blips immediately with loading state
        const blipsWithLocation = blipsData.map(blip => ({
          ...blip,
          location_name: 'Loading location...',
          likes_count: 0,
          comment_count: 0,
        }));
        setBlips(blipsWithLocation);

        // Get Google Maps API key
        const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

        // OPTIMIZED: Batch geocoding and deduplicate coordinates
        (async () => {
          try {
            // Step 1: Get all likes counts and comment counts in parallel (non-blocking)
            const likesPromises = blipsData.map(blip => getBlipLikes(blip.id));
            const commentsPromises = blipsData.map(blip => getBlipCommentCount(blip.id));
            const [likesResults, commentsResults] = await Promise.all([
              Promise.all(likesPromises),
              Promise.all(commentsPromises)
            ]);
            const likesMap = new Map(blipsData.map((blip, i) => [blip.id, likesResults[i].count]));
            const commentsMap = new Map(blipsData.map((blip, i) => [blip.id, commentsResults[i]]));

            // Step 2: Deduplicate coordinates (round to 3 decimal places ≈ 111m precision)
            // Multiple blips at same/nearby location = 1 API call
            const coordsCache = new Map<string, string>();
            const uniqueCoords = new Map<string, { lat: number; lng: number }>();

            blipsData.forEach(blip => {
              const coordKey = `${blip.latitude.toFixed(3)},${blip.longitude.toFixed(3)}`;
              if (!uniqueCoords.has(coordKey)) {
                uniqueCoords.set(coordKey, { lat: blip.latitude, lng: blip.longitude });
              }
            });

            logger.log(`📍 Geocoding optimization: ${blipsData.length} blips → ${uniqueCoords.size} unique locations`);

            // Step 3: Fetch location names for unique coordinates only
            if (apiKey) {
              const geocodePromises = Array.from(uniqueCoords.entries()).map(async ([coordKey, coords]) => {
                try {
                  const response = await fetch(
                    `https://maps.googleapis.com/maps/api/geocode/json?latlng=${coords.lat},${coords.lng}&key=${apiKey}`
                  );
                  const data = await response.json();

                  let locationName = 'Unknown Location';
                  if (data.results && data.results.length > 0) {
                    const result = data.results[0];
                    const addressComponents = result.address_components;
                    const locality = addressComponents.find((c: any) => c.types.includes('locality'))?.long_name;
                    const neighborhood = addressComponents.find((c: any) => c.types.includes('neighborhood'))?.long_name;
                    locationName = neighborhood || locality || result.formatted_address.split(',')[0];
                  }

                  coordsCache.set(coordKey, locationName);
                } catch (geoError) {
                  logger.error('Error fetching location name:', geoError);
                  coordsCache.set(coordKey, 'Unknown Location');
                }
              });

              await Promise.all(geocodePromises);
            }

            // Step 4: Update all blips with cached location names, likes, and comments
            setBlips(prev => {
              return prev.map(blip => {
                const coordKey = `${blip.latitude.toFixed(3)},${blip.longitude.toFixed(3)}`;
                return {
                  ...blip,
                  likes_count: likesMap.get(blip.id) || 0,
                  comment_count: commentsMap.get(blip.id) || 0,
                  location_name: coordsCache.get(coordKey) || 'Unknown Location',
                };
              });
            });
          } catch (error) {
            logger.error('Error in background loading:', error);
          }
        })();
      }

      // PERFORMANCE OPTIMIZATION: Load all remaining data in parallel
      const parallelPromises: Promise<any>[] = [
        // Load categories with blip counts and privacy info
        getUserCategoriesWithPrivacy(userId, currentUser?.id || null)
          .then(userCategories => {
            setCategories(userCategories);
            return userCategories;
          })
          .catch(categoryError => {
            logger.error('Error loading categories:', categoryError);
            return null;
          }),

        // Load followers count
        (async () => {
          const { count } = await supabase
            .from('followers')
            .select('*', { count: 'exact', head: true })
            .eq('following_id', userId);
          setFollowersCount(count || 0);
          return count;
        })(),

        // Load friends count
        (async () => {
          const { data: friendsCount, error: friendsError } = await supabase
            .rpc('get_friends_count', { target_user_id: userId });
          if (friendsError) {
            logger.error('❌ Error loading friends count:', friendsError);
            setFriendsCount(0);
          } else {
            setFriendsCount(friendsCount || 0);
          }
          return friendsCount;
        })(),
      ];

      // If viewing own profile, load saved blips count
      if (currentUser?.id === userId) {
        parallelPromises.push(
          getSavedBlipsCount()
            .then(savedCount => {
              setSavedBlipsCount(savedCount);
              return savedCount;
            })
        );
      }

      // If logged in, check relationship status in parallel
      if (currentUser) {
        parallelPromises.push(
          // Check if following
          (async () => {
            const { data: followData } = await supabase
              .from('followers')
              .select('id')
              .eq('follower_id', currentUser.id)
              .eq('following_id', userId)
              .single();
            setIsFollowing(!!followData);
            return followData;
          })(),

          // Check if friend request sent
          (async () => {
            const { data: friendRequestData } = await supabase
              .from('friend_requests')
              .select('id')
              .eq('sender_id', currentUser.id)
              .eq('receiver_id', userId)
              .eq('status', 'pending')
              .single();
            setFriendRequestSent(!!friendRequestData);
            return friendRequestData;
          })(),

          // Check if already friends
          (async () => {
            const { data: acceptedFriendData } = await supabase
              .from('friend_requests')
              .select('id')
              .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
              .eq('status', 'accepted')
              .maybeSingle();
            setAreFriends(!!acceptedFriendData);
            return acceptedFriendData;
          })(),

          // Check if blocked
          (async () => {
            const blocked = await isUserBlocked(userId);
            setIsBlocked(blocked);
            return blocked;
          })()
        );
      }

      // Wait for all parallel queries to complete
      await Promise.all(parallelPromises);

      // CRITICAL FIX: Always set isLoading to false when done
      setIsLoading(false);
    } catch (error) {
      logger.error('❌ Unexpected error loading profile:', error);
      setLoadError('An unexpected error occurred. Please try again.');
      setIsLoading(false);
    }
  }, [userId, currentUser]);

  const handleAddFriend = async () => {
    if (!currentUser) return;

    if (areFriends) {
      // Unfriend - delete the accepted friend request
      await supabase
        .from('friend_requests')
        .delete()
        .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
        .eq('status', 'accepted');

      // Don't auto-unfollow when unfriending - following is independent
      // User must manually unfollow if they want to

      setAreFriends(false);
      // Don't change isFollowing state - keep the follow status as is
      // Also update friends count
      setFriendsCount(prev => Math.max(0, prev - 1));
    } else if (friendRequestSent) {
      // Cancel friend request
      await supabase
        .from('friend_requests')
        .delete()
        .eq('sender_id', currentUser.id)
        .eq('receiver_id', userId)
        .eq('status', 'pending');

      // Don't auto-unfollow when canceling - following is independent
      // User must manually unfollow if they want to

      setFriendRequestSent(false);
      // Don't change isFollowing state - keep the follow status as is
    } else {
      // Check if the other user already sent us a friend request
      const { data: existingRequest } = await supabase
        .from('friend_requests')
        .select('id')
        .eq('sender_id', userId)
        .eq('receiver_id', currentUser.id)
        .eq('status', 'pending')
        .single();

      if (existingRequest) {
        // Accept their existing request instead of creating a new one
        await supabase
          .from('friend_requests')
          .update({ status: 'accepted' })
          .eq('id', existingRequest.id);

        // Auto-follow when becoming friends (one-way)
        const { error: followError } = await supabase
          .from('followers')
          .insert([
            {
              follower_id: currentUser.id,
              following_id: userId,
            },
          ]);

        // Ignore duplicate key errors (user may already be following)
        if (followError && followError.code !== '23505') {
          logger.error('Error creating follower relationship:', followError);
        }

        // Update UI - now friends, not just request sent
        setAreFriends(true);
        setIsFollowing(true);
        setFollowersCount(prev => prev + 1);
        setFriendsCount(prev => prev + 1);
      } else {
        // No existing request from them, send a new friend request
        await supabase
          .from('friend_requests')
          .insert([
            {
              sender_id: currentUser.id,
              receiver_id: userId,
              status: 'pending',
            },
          ]);

        // Auto-follow when sending friend request (one-way)
        const { error: followError } = await supabase
          .from('followers')
          .insert([
            {
              follower_id: currentUser.id,
              following_id: userId,
            },
          ]);

        // Ignore duplicate key errors (user may already be following)
        if (followError && followError.code !== '23505') {
          logger.error('Error creating follower relationship:', followError);
        }

        setFriendRequestSent(true);
        setIsFollowing(true); // Update UI state
        setFollowersCount(prev => prev + 1); // Update count
      }
    }
  };

  const handleFollow = async () => {
    if (!currentUser) return;

    if (isFollowing) {
      // Unfollow
      await supabase
        .from('followers')
        .delete()
        .eq('follower_id', currentUser.id)
        .eq('following_id', userId);

      setIsFollowing(false);
      setFollowersCount(prev => prev - 1);
    } else {
      // Follow
      await supabase
        .from('followers')
        .insert([
          {
            follower_id: currentUser.id,
            following_id: userId,
          },
        ]);

      setIsFollowing(true);
      setFollowersCount(prev => prev + 1);
    }
  };

  const handleMessage = async () => {
    if (!currentUser || !profile) return;

    const conversation = await getOrCreateConversation(profile.id);
    if (conversation) {
      router.push({
        pathname: '/messages/conversation',
        params: {
          conversationId: conversation.id,
          userId: profile.id,
          username: profile.username,
        },
      });
    }
  };

  const formatCount = (count: number): string => {
    if (count >= 1000000) {
      return `${(count / 1000000).toFixed(1)}M`;
    } else if (count >= 1000) {
      return `${(count / 1000).toFixed(1)}K`;
    }
    return count.toString();
  };

  const handleEditAvatar = async () => {
    // Request permission first
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'We need access to your photos to update your profile picture.');
      return;
    }

    const { status: cameraStatus } = await ImagePicker.requestCameraPermissionsAsync();

    // Show action sheet
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Cancel', 'Take Photo', 'Choose from Library'],
          cancelButtonIndex: 0,
        },
        async (buttonIndex) => {
          if (buttonIndex === 1) {
            // Take Photo
            if (cameraStatus !== 'granted') {
              Alert.alert('Permission Required', 'We need camera access to take a photo.');
              return;
            }
            const result = await ImagePicker.launchCameraAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.8,
            });

            if (!result.canceled) {
              await uploadAvatar(result.assets[0].uri);
            }
          } else if (buttonIndex === 2) {
            // Choose from Library
            const result = await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ImagePicker.MediaTypeOptions.Images,
              allowsEditing: true,
              aspect: [1, 1],
              quality: 0.8,
            });

            if (!result.canceled) {
              await uploadAvatar(result.assets[0].uri);
            }
          }
        }
      );
    } else {
      // Android - show custom alert
      Alert.alert(
        'Update Profile Picture',
        'Choose an option',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Take Photo',
            onPress: async () => {
              if (cameraStatus !== 'granted') {
                Alert.alert('Permission Required', 'We need camera access to take a photo.');
                return;
              }
              const result = await ImagePicker.launchCameraAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.8,
              });

              if (!result.canceled) {
                await uploadAvatar(result.assets[0].uri);
              }
            },
          },
          {
            text: 'Choose from Library',
            onPress: async () => {
              const result = await ImagePicker.launchImageLibraryAsync({
                mediaTypes: ImagePicker.MediaTypeOptions.Images,
                allowsEditing: true,
                aspect: [1, 1],
                quality: 0.8,
              });

              if (!result.canceled) {
                await uploadAvatar(result.assets[0].uri);
              }
            },
          },
        ]
      );
    }
  };

  const handleEditDisplayName = () => {
    if (!currentUser || !profile) return;

    if (Platform.OS === 'ios') {
      // iOS: Use Alert.prompt
      Alert.prompt(
        'Edit Display Name',
        'Enter a new display name:',
        [
          {
            text: 'Cancel',
            style: 'cancel',
          },
          {
            text: 'Save',
            onPress: (displayName?: string) => {
              saveDisplayName(displayName || '');
            },
          },
        ],
        'plain-text',
        profile.display_name || profile.username
      );
    } else {
      // Android: Show modal
      setNewDisplayName(profile.display_name || profile.username);
      setShowEditDisplayNameModal(true);
    }
  };

  const saveDisplayName = async (displayName: string) => {
    if (!currentUser) return;

    if (!displayName || displayName.trim() === '') {
      Alert.alert('Error', 'Display name cannot be empty.');
      return;
    }

    try {
      const { error } = await supabase
        .from('users')
        .update({ display_name: displayName.trim() })
        .eq('id', currentUser.id);

      if (error) throw error;

      // Reload profile to show updated display name
      await loadProfileData();
      Alert.alert('Success', 'Display name updated!');
      setShowEditDisplayNameModal(false);
    } catch (error) {
      logger.error('Error updating display name:', error);
      Alert.alert('Error', 'Failed to update display name. Please try again.');
    }
  };

  const handleBlockUser = async () => {
    try {
      if (isBlocked) {
        // Unblock user
        await unblockUser(userId);
        setIsBlocked(false);
        // Reload profile to update relationship status
        await loadProfileData();
        Alert.alert('Success', `You have unblocked @${profile?.username}`);
      } else {
        // Block user
        Alert.alert(
          'Block User',
          `Are you sure you want to block @${profile?.username}? They won't be able to see your profile or content. You will be unfollowed from each other.`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Block',
              style: 'destructive',
              onPress: async () => {
                try {
                  await blockUser(userId);
                  setIsBlocked(true);
                  // Navigate away IMMEDIATELY since we can no longer see blocked users due to RLS
                  router.back();
                  // Show success message after navigating away
                  setTimeout(() => {
                    Alert.alert('Blocked', `You have blocked @${profile?.username}. They can no longer see your content.`);
                  }, 100);
                } catch (error: any) {
                  logger.error('Error blocking user:', error);
                  Alert.alert('Error', error.message || 'Failed to block user. Please try again.');
                }
              },
            },
          ]
        );
      }
    } catch (error) {
      logger.error('Error blocking/unblocking user:', error);
      Alert.alert('Error', 'Failed to update block status. Please try again.');
    }
  };

  const handleMenuPress = () => {
    const isOwnProfile = currentUser?.id === userId;

    if (Platform.OS === 'ios') {
      if (isOwnProfile) {
        // Own profile - show Edit Display Name, Apply for Verification, Admin options (if admin), and Log Out
        const options = isAdmin
          ? ['Cancel', 'Edit Display Name', 'Apply for Verification', 'Admin: Verify Users', 'Log Out']
          : ['Cancel', 'Edit Display Name', 'Apply for Verification', 'Log Out'];
        const destructiveButtonIndex = isAdmin ? 4 : 3;

        ActionSheetIOS.showActionSheetWithOptions(
          {
            options,
            destructiveButtonIndex,
            cancelButtonIndex: 0,
          },
          async (buttonIndex) => {
            if (buttonIndex === 1) {
              handleEditDisplayName();
            } else if (buttonIndex === 2) {
              router.push('/apply-verification');
            } else if (isAdmin && buttonIndex === 3) {
              router.push('/admin/verify');
            } else if (buttonIndex === (isAdmin ? 4 : 3)) {
              await handleLogout();
            }
          }
        );
      } else {
        // Other user's profile - show Block and Report
        const blockText = isBlocked ? 'Unblock this user' : 'Block this user';
        ActionSheetIOS.showActionSheetWithOptions(
          {
            options: ['Cancel', blockText, 'Report this profile'],
            destructiveButtonIndex: isBlocked ? -1 : 1, // Block is destructive only when blocking
            cancelButtonIndex: 0,
          },
          (buttonIndex) => {
            if (buttonIndex === 1) {
              handleBlockUser();
            } else if (buttonIndex === 2) {
              setShowReportModal(true);
            }
          }
        );
      }
    } else {
      // Android
      if (isOwnProfile) {
        const androidOptions = [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Edit Display Name',
            onPress: handleEditDisplayName,
          },
          {
            text: 'Apply for Verification',
            onPress: () => router.push('/apply-verification'),
          },
        ];

        // Add admin option if user is admin
        if (isAdmin) {
          androidOptions.push({
            text: 'Admin: Verify Users',
            onPress: () => router.push('/admin/verify'),
          });
        }

        androidOptions.push({
          text: 'Log Out',
          onPress: handleLogout,
        } as const);

        Alert.alert('Menu', 'Choose an option', androidOptions as any);
      } else{
        const blockText = isBlocked ? 'Unblock this user' : 'Block this user';
        Alert.alert(
          'Menu',
          'Choose an option',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: blockText,
              style: isBlocked ? 'default' : 'destructive',
              onPress: handleBlockUser,
            },
            {
              text: 'Report this profile',
              style: 'destructive',
              onPress: () => setShowReportModal(true),
            },
          ]
        );
      }
    }
  };

  const handleLogout = async () => {
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        Alert.alert('Error', 'Failed to log out. Please try again.');
        return;
      }
      router.replace('/auth/login');
    } catch (error) {
      Alert.alert('Error', 'An unexpected error occurred.');
    }
  };

  const handleSubmitReport = async () => {
    if (!currentUser || !reportReason) {
      Alert.alert('Error', 'Please select a reason for reporting.');
      return;
    }

    try {
      const { error } = await supabase
        .from('profile_reports')
        .insert([
          {
            reported_user_id: userId,
            reported_by: currentUser.id,
            reason: reportReason,
            details: reportDetails.trim() || null,
            status: 'pending',
          },
        ]);

      if (error) throw error;

      setShowReportModal(false);
      setReportReason(null);
      setReportDetails('');
      Alert.alert('Report Submitted', 'Thank you for reporting. We will review this profile.');
    } catch (error) {
      logger.error('Error submitting report:', error);
      Alert.alert('Error', 'Failed to submit report. Please try again.');
    }
  };

  const uploadAvatar = async (imageUri: string) => {
    if (!currentUser) return;

    try {
      // Upload image to storage
      const avatarUrl = await uploadProfileImage(imageUri, currentUser.id);

      // Update user profile in database
      const { error } = await supabase
        .from('users')
        .update({ avatar_url: avatarUrl })
        .eq('id', currentUser.id);

      if (error) throw error;

      // Reload profile data
      await loadProfileData();

      Alert.alert('Success', 'Profile picture updated!');
    } catch (error: any) {
      logger.error('Error uploading avatar:', error);

      // Show detailed error message to help users understand what went wrong
      const errorMessage = error?.message || 'Failed to update profile picture. Please try again.';
      Alert.alert('Upload Failed', errorMessage);
    }
  };

  // Category management handlers
  const handleCustomHexInput = (text: string) => {
    // Remove any non-hex characters and ensure it starts with #
    let cleaned = text.toUpperCase().replace(/[^0-9A-F#]/g, '');

    // Ensure it starts with #
    if (cleaned.length > 0 && !cleaned.startsWith('#')) {
      cleaned = '#' + cleaned;
    }

    // Limit to 7 characters (#RRGGBB)
    if (cleaned.length > 7) {
      cleaned = cleaned.substring(0, 7);
    }

    setCustomHexInput(cleaned);

    // If valid hex color, update the selected color
    if (/^#[0-9A-F]{6}$/.test(cleaned)) {
      setNewCategoryColor(cleaned);
    }
  };

  const handleAddCategory = async () => {
    if (!currentUser) return;

    if (!newCategoryName.trim()) {
      Alert.alert('Error', 'Please enter a category name.');
      return;
    }

    try {
      await createCategory(currentUser.id, {
        name: newCategoryName.trim(),
        color: newCategoryColor,
        icon: newCategoryIcon,
        order_index: categories.length,
      });

      // Reload categories
      const userCategories = await getUserCategoriesWithCounts(currentUser.id);
      setCategories(userCategories);

      // Reset form and close modal
      setNewCategoryName('');
      setNewCategoryIcon('📁');
      setNewCategoryColor(CATEGORY_COLORS[0].primary);
      setCustomHexInput('');
      setShowAddCategoryModal(false);

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Success', 'Category created!');
    } catch (error) {
      logger.error('Error creating category:', error);
      Alert.alert('Error', 'Failed to create category. Please try again.');
    }
  };

  const handleDeleteCategory = async () => {
    if (!currentUser || !categoryToDelete) return;

    try {
      // Find the General category
      const generalCategory = categories.find(cat => cat.name.toLowerCase() === 'general');
      if (!generalCategory) {
        Alert.alert('Error', 'General category not found.');
        return;
      }

      // Get all blips in this category and reassign to General
      const { data: blipsInCategory } = await supabase
        .from('blips')
        .select('id')
        .eq('category_id', categoryToDelete.id)
        .eq('user_id', currentUser.id);

      if (blipsInCategory && blipsInCategory.length > 0) {
        // Reassign all blips to General category
        for (const blip of blipsInCategory) {
          await assignBlipToCategory(blip.id, generalCategory.id);
        }
      }

      // Delete the category
      await deleteCategory(categoryToDelete.id);

      // Reload categories and blips
      const userCategories = await getUserCategoriesWithCounts(currentUser.id);
      setCategories(userCategories);
      await loadProfileData();

      // Close modal
      setShowDeleteCategoryModal(false);
      setCategoryToDelete(null);

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Success', `Category deleted. ${blipsInCategory?.length || 0} blips moved to General.`);
    } catch (error) {
      logger.error('Error deleting category:', error);
      Alert.alert('Error', 'Failed to delete category. Please try again.');
    }
  };

  const handleEditCategory = async () => {
    if (!currentUser || !categoryToEdit) return;

    // Validate category name
    const trimmedName = editCategoryName.trim();
    if (!trimmedName) {
      Alert.alert('Error', 'Category name cannot be empty.');
      return;
    }

    // Check if name is "General" (reserved)
    if (trimmedName.toLowerCase() === 'general' && categoryToEdit.name.toLowerCase() !== 'general') {
      Alert.alert('Error', '"General" is a reserved category name.');
      return;
    }

    // Check for duplicate names (excluding current category)
    const duplicateCategory = categories.find(
      cat => cat.name.toLowerCase() === trimmedName.toLowerCase() && cat.id !== categoryToEdit.id
    );
    if (duplicateCategory) {
      Alert.alert('Error', 'A category with this name already exists.');
      return;
    }

    try {
      // Update the category
      await updateCategory(categoryToEdit.id, { name: trimmedName });

      // Reload categories
      const userCategories = await getUserCategoriesWithCounts(currentUser.id);
      setCategories(userCategories);

      // Close modal and reset state
      setShowEditCategoryModal(false);
      setCategoryToEdit(null);
      setEditCategoryName('');

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      Alert.alert('Success', 'Category renamed successfully.');
    } catch (error) {
      logger.error('Error editing category:', error);
      Alert.alert('Error', 'Failed to rename category. Please try again.');
    }
  };

  const handleCategoryPress = async (category: CategoryWithBlipCount) => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    // Toggle filter: if clicking same category, clear filter; otherwise set new filter
    if (selectedCategoryFilter === category.id) {
      setSelectedCategoryFilter(null);
      setSavedBlips([]); // Clear saved blips cache
    } else {
      setSelectedCategoryFilter(category.id);

      // If selecting saved blips category, load the saved blips
      if (category.id === 'SAVED_BLIPS') {
        const saved = await getSavedBlips();

        // Fetch usernames for all saved blips
        const userIds = [...new Set(saved.map(b => b.user_id))];
        const { data: usersData } = await supabase
          .from('users')
          .select('id, username')
          .in('id', userIds);

        const usernameMap = new Map(usersData?.map(u => [u.id, u.username]) || []);

        // Transform to UserBlip format with actual usernames
        const savedUserBlips: UserBlip[] = saved.map(blip => ({
          id: blip.id,
          user_id: blip.user_id,
          username: usernameMap.get(blip.user_id) || 'Unknown',
          video_url: blip.video_url,
          thumbnail_url: blip.thumbnail_url,
          title: blip.title,
          views_count: 0, // SavedBlip doesn't have views_count
          latitude: blip.latitude,
          longitude: blip.longitude,
          location_name: 'Loading...',
          likes_count: 0,
          comment_count: 0,
          created_at: blip.blip_created_at,
        }));
        setSavedBlips(savedUserBlips);
      }
    }
  };

  const handleCategoryLongPress = (category: CategoryWithBlipCount) => {
    if (!isOwnProfile || category.name.toLowerCase() === 'general') return;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Cancel', 'Edit Category', 'Delete Category'],
          destructiveButtonIndex: 2,
          cancelButtonIndex: 0,
        },
        (buttonIndex) => {
          if (buttonIndex === 1) {
            // Edit Category
            setCategoryToEdit(category);
            setEditCategoryName(category.name);
            setShowEditCategoryModal(true);
          } else if (buttonIndex === 2) {
            // Delete Category
            setCategoryToDelete(category);
            setShowDeleteCategoryModal(true);
          }
        }
      );
    } else {
      Alert.alert(
        'Category Options',
        `What would you like to do with "${category.name}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Edit Category',
            onPress: () => {
              setCategoryToEdit(category);
              setEditCategoryName(category.name);
              setShowEditCategoryModal(true);
            },
          },
          {
            text: 'Delete Category',
            style: 'destructive',
            onPress: () => {
              setCategoryToDelete(category);
              setShowDeleteCategoryModal(true);
            },
          },
        ]
      );
    }
  };

  // Sort and filter blips based on selected options - MUST be before any conditional returns
  const sortedBlips = useMemo(() => {
    let blipsCopy = [...blips];

    // First, filter by category if one is selected
    if (selectedCategoryFilter === 'SAVED_BLIPS') {
      // Special case: show saved blips
      blipsCopy = savedBlips;
    } else if (selectedCategoryFilter) {
      blipsCopy = blipsCopy.filter(blip => (blip as any).category_id === selectedCategoryFilter);
    }

    // Then sort the filtered results
    if (sortBy === 'newest') {
      return blipsCopy; // Already sorted by created_at desc
    } else if (sortBy === 'most_liked') {
      return blipsCopy.sort((a, b) => (b.likes_count || 0) - (a.likes_count || 0));
    } else if (userLocation && (sortBy === 'nearest' || sortBy === 'furthest')) {
      // Calculate distance for each blip
      const blipsWithDistance = blipsCopy.map(blip => {
        const distance = Math.sqrt(
          Math.pow(blip.latitude - userLocation.latitude, 2) +
          Math.pow(blip.longitude - userLocation.longitude, 2)
        );
        return { ...blip, distance };
      });

      // Sort by distance
      if (sortBy === 'nearest') {
        return blipsWithDistance.sort((a, b) => a.distance - b.distance);
      } else {
        return blipsWithDistance.sort((a, b) => b.distance - a.distance);
      }
    }

    return blipsCopy;
  }, [blips, sortBy, userLocation, selectedCategoryFilter, savedBlips]);

  // Show loading state with proper UI
  // Show blocked profile state
  if (isProfileBlocked) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.menuButton} />
        </View>
        <View style={styles.loadingContainer}>
          <Text style={{ fontSize: 48, marginBottom: 16 }}>🚫</Text>
          <Text style={[styles.loadingText, { fontSize: 18, fontWeight: '600' }]}>
            Profile Not Available
          </Text>
          <Text style={[styles.loadingText, { marginTop: 8, textAlign: 'center', paddingHorizontal: 32 }]}>
            This profile cannot be viewed due to blocking restrictions.
          </Text>
        </View>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.menuButton} />
        </View>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#FF6B9D" />
          <Text style={styles.loadingText}>
            Loading profile...
          </Text>
        </View>
      </View>
    );
  }

  // Show error state with retry option
  if (loadError || !profile) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
            <Text style={styles.backIcon}>←</Text>
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Profile</Text>
          <View style={styles.menuButton} />
        </View>
        <View style={styles.errorContainer}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <Text style={styles.errorText}>
            {loadError || 'Profile not found'}
          </Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
              loadProfileData();
            }}
            activeOpacity={0.8}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const isOwnProfile = currentUser?.id === userId;

  const handleViewOnMap = () => {
    router.push({
      pathname: '/tabs',
      params: { filterUserId: userId, filterUsername: profile?.username || '' },
    });
  };

  // Render function for FlatList items (2 columns)
  const renderBlipItem = ({ item, index }: { item: UserBlip; index: number }) => {
    // For 2-column layout, add margin on alternating items
    const isLeftColumn = index % 2 === 0;
    // Check if this specific blip belongs to the current user (not just if viewing own profile)
    const isActuallyOwnBlip = currentUser?.id === item.user_id;
    return (
      <View style={[styles.blipCardWrapper, isLeftColumn && { marginRight: 8 }]}>
        <BlipCard blip={item} isOwnProfile={isActuallyOwnBlip} />
      </View>
    );
  };

  // Header component for FlatList
  const ListHeaderComponent = () => {
    // Determine if stats should be clickable
    // Private profiles: only owner and friends can see follower/friend lists
    const canViewStats = isOwnProfile || !profile.is_private || areFriends;

    return (
    <>
      {/* Profile Info */}
      <View style={styles.profileSection}>
        {/* Premium Gradient Header Background with Multi-Layer Effects */}
        <LinearGradient
          colors={['#FF6B9D', '#C44FB3', '#8B5CF6', '#0A0A0A']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1.5 }}
          style={styles.profileHeaderGradient}
        >
          {/* Gradient Overlay for Depth */}
          <LinearGradient
            colors={['rgba(255, 107, 157, 0.3)', 'transparent', 'rgba(139, 92, 246, 0.2)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.profileHeaderOverlay}
          />
        </LinearGradient>

        {/* Top Accent Bar with Glow */}
        <View style={styles.profileHeaderAccent} />
          <View style={styles.statsRow}>
            {canViewStats ? (
              <TouchableOpacity
                style={styles.statItem}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                }}
              >
                <Text style={styles.statNumber}>
                  {formatCount(followersCount)}
                </Text>
                <Text style={styles.statLabel}>Followers</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.statItem}>
                <Text style={styles.statNumber}>
                  {formatCount(followersCount)}
                </Text>
                <Text style={styles.statLabel}>Followers</Text>
              </View>
            )}

            <View style={styles.avatarContainer}>
              {/* Story Ring Avatar with multi-layer glow */}
              <View style={styles.avatarGlowOuter} />
              <View style={styles.avatarGlowMiddle} />
              <View style={styles.avatarGlowInner} />

              <StoryRingAvatar
                userId={userId}
                avatarUrl={profile.avatar_url}
                size={120}
                ringThickness={4}
                ringGap={3}
                onPress={() => {
                  // Open announcement modal
                  setShowAnnouncementModal(true);
                }}
              />

              {/* Verified badge with enhanced glow - only show for verified users */}
              {profile.is_verified && (
                <View style={styles.verifiedBadge}>
                  <View style={styles.verifiedBadgeGlow} />
                  <View style={styles.verifiedBadgeGlowPulse} />
                  <LinearGradient
                    colors={['#5B7FFF', '#4A6FEE']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.verifiedBadgeInner}
                  >
                    <Text style={styles.verifiedIcon}>✓</Text>
                  </LinearGradient>
                </View>
              )}

              {/* Edit button - only show on own profile */}
              {isOwnProfile && (
                <TouchableOpacity style={styles.editAvatarButton} onPress={handleEditAvatar}>
                  <LinearGradient
                    colors={['#FF6B9D', '#FFA06B']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.editIconContainer}
                  >
                    <Text style={styles.editAvatarIcon}>✎</Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}

              {/* Add announcement button - only show on own profile */}
              {isOwnProfile && (
                <TouchableOpacity
                  style={[
                    styles.addAnnouncementButton,
                    hasActiveAnnouncement && styles.addAnnouncementButtonDisabled
                  ]}
                  onPress={() => {
                    if (hasActiveAnnouncement) {
                      // Show feedback when disabled
                      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
                      Alert.alert(
                        'Active Announcement',
                        'You already have an active announcement. Delete it to post a new one.',
                        [{ text: 'OK', style: 'default' }]
                      );
                      return;
                    }
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                    router.push('/blip/record');
                  }}
                  disabled={hasActiveAnnouncement}
                  activeOpacity={hasActiveAnnouncement ? 1 : 0.7}
                >
                  <LinearGradient
                    colors={hasActiveAnnouncement ? ['#999', '#666'] : ['#5B7FFF', '#9D6BFF']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.addAnnouncementIconContainer}
                  >
                    <Text style={styles.addAnnouncementIcon}>+</Text>
                  </LinearGradient>
                </TouchableOpacity>
              )}
            </View>

            {canViewStats ? (
              <TouchableOpacity
                style={styles.statItem}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  router.push({
                    pathname: '/friends-list',
                    params: { userId: userId }
                  });
                }}
              >
                <Text style={styles.statNumber}>
                  {formatCount(friendsCount)}
                </Text>
                <Text style={styles.statLabel}>Friends</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.statItem}>
                <Text style={styles.statNumber}>
                  {formatCount(friendsCount)}
                </Text>
                <Text style={styles.statLabel}>Friends</Text>
              </View>
            )}
          </View>

          <Text style={styles.displayName}>
            {profile.display_name || profile.username}
          </Text>

          {profile.location && (
            <View style={styles.locationRow}>
              <LinearGradient
                colors={['rgba(255, 107, 157, 0.2)', 'rgba(139, 92, 246, 0.15)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.locationGradientBg}
              >
                <View style={styles.locationIconContainer}>
                  <LinearGradient
                    colors={['#FF6B9D', '#C44FB3']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.locationIconGradient}
                  >
                    <Text style={styles.locationIcon}>📍</Text>
                  </LinearGradient>
                </View>
                <Text style={styles.locationText}>
                  {profile.location}
                </Text>
              </LinearGradient>
            </View>
          )}

          {profile.bio && (
            <Text style={styles.bio}>{profile.bio}</Text>
          )}

          {/* Total Blips Stat */}
          <View style={styles.totalBlipsContainer}>
            <Text style={styles.totalBlipsNumber}>{formatCount(blips.length)}</Text>
            <Text style={styles.totalBlipsLabel}>
              Total Blips
            </Text>
          </View>

          {/* Action Buttons */}
          {!isOwnProfile && (
            <View style={styles.actionButtons}>
              <TouchableOpacity
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  handleFollow();
                }}
                style={styles.followButtonWrapper}
                activeOpacity={0.8}
              >
                <LinearGradient
                  colors={isFollowing ? ['#888', '#666'] : ['#FF6B9D', '#FFA06B']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.followButton}
                >
                  <Text style={styles.followButtonIcon}>👤</Text>
                  <Text style={styles.followButtonText}>
                    {isFollowing ? 'Following' : 'Follow'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.addFriendButton,
                  (friendRequestSent || areFriends) && styles.addFriendButtonRequested
                ]}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  handleAddFriend();
                }}
                activeOpacity={0.7}
              >
                <Text style={styles.addFriendIcon}>👥</Text>
                <Text style={[
                  styles.addFriendText,
                  (friendRequestSent || areFriends) && styles.addFriendTextRequested
                ]}>
                  {areFriends ? 'Unfriend' : friendRequestSent ? 'Requested' : 'Add Friend'}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {!isOwnProfile && (
            <TouchableOpacity
              style={styles.messageButton}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                handleMessage();
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.messageIcon}>💬</Text>
              <Text style={styles.messageText}>Message</Text>
            </TouchableOpacity>
          )}
        </View>

      {/* Categories Section - only show if profile is not private or viewer is friends */}
      {canViewStats && (categories.length > 0 || (isOwnProfile && savedBlipsCount > 0)) && (
        <View style={styles.categoriesSection}>
          <View style={styles.categoriesHeader}>
            <View style={styles.categoriesTitleWrapper}>
              {/* Glowing Vertical Accent Bar */}
              <LinearGradient
                colors={['#FF6B9D', '#C44FB3', '#8B5CF6']}
                start={{ x: 0, y: 0 }}
                end={{ x: 0, y: 1 }}
                style={styles.categoriesIconAccent}
              />
              <Text style={styles.categoriesTitle}>
                Categories
              </Text>
              {/* Active Filter Indicator Dot */}
              {selectedCategoryFilter && (
                <View style={styles.categoryActiveDot} />
              )}
            </View>
            {isOwnProfile && (
              <TouchableOpacity
                style={styles.addCategoryButton}
                onPress={() => setShowAddCategoryModal(true)}
              >
                <LinearGradient
                  colors={['#FF6B9D', '#FFA06B']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.addCategoryButtonGradient}
                >
                  <Text style={styles.addCategoryIcon}>+</Text>
                </LinearGradient>
              </TouchableOpacity>
            )}
          </View>

          {/* Show active filter indicator */}
          {selectedCategoryFilter && (
            <View style={styles.categoryFilterIndicator}>
              <LinearGradient
                colors={['rgba(139, 92, 246, 0.3)', 'rgba(255, 107, 157, 0.2)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.categoryFilterGradient}
              >
                <View style={styles.categoryFilterDot} />
                <Text style={styles.categoryFilterText}>
                  Showing: {selectedCategoryFilter === 'SAVED_BLIPS' ? 'Saved Blips' : categories.find(c => c.id === selectedCategoryFilter)?.name || 'Category'}
                </Text>
                <TouchableOpacity
                  style={styles.categoryFilterClear}
                  onPress={() => {
                    setSelectedCategoryFilter(null);
                    setSavedBlips([]);
                  }}
                >
                  <LinearGradient
                    colors={['#FF6B9D', '#FFA06B']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.categoryFilterClearGradient}
                  >
                    <Text style={styles.categoryFilterClearText}>Clear</Text>
                  </LinearGradient>
                </TouchableOpacity>
              </LinearGradient>
            </View>
          )}

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.categoriesScrollContent}
          >
            {/* Saved Blips virtual category - only show on own profile */}
            {isOwnProfile && savedBlipsCount > 0 && (
              <TouchableOpacity
                key="SAVED_BLIPS"
                onPress={() => handleCategoryPress({
                  id: 'SAVED_BLIPS',
                  user_id: userId,
                  name: 'Saved Blips',
                  color: '#9B59B6',
                  icon: '🔖',
                  order_index: -1,
                  created_at: new Date().toISOString(),
                  updated_at: new Date().toISOString(),
                  blip_count: savedBlipsCount,
                })}
                activeOpacity={0.8}
                style={[
                  selectedCategoryFilter === 'SAVED_BLIPS' && styles.categoryCardActive
                ]}
              >
                <CategoryCardRedesigned
                  category={{
                    id: 'SAVED_BLIPS',
                    user_id: userId,
                    name: 'Saved Blips',
                    color: CATEGORY_COLORS[8].primary, // Plum color for saved blips
                    icon: '🔖',
                    order_index: -1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    blip_count: savedBlipsCount,
                  }}
                  index={0}
                  onPress={() => handleCategoryPress({
                    id: 'SAVED_BLIPS',
                    user_id: userId,
                    name: 'Saved Blips',
                    color: CATEGORY_COLORS[8].primary, // Plum color for saved blips
                    icon: '🔖',
                    order_index: -1,
                    created_at: new Date().toISOString(),
                    updated_at: new Date().toISOString(),
                    blip_count: savedBlipsCount,
                  })}
                  onOpenInMap={() => {
                    // Navigate to map with saved blips filter
                    router.push({
                      pathname: '/tabs',
                      params: {
                        filterUserId: userId,
                        filterUsername: profile?.username || '',
                        showSavedBlips: 'true',
                      },
                    });
                  }}
                />
              </TouchableOpacity>
            )}

            {/* Category cards with staggered animations */}
            {categories.map((category, index) => (
              <TouchableOpacity
                key={category.id}
                onPress={() => handleCategoryPress(category)}
                onLongPress={() => handleCategoryLongPress(category)}
                activeOpacity={0.8}
                style={[
                  selectedCategoryFilter === category.id && styles.categoryCardActive
                ]}
              >
                <CategoryCardRedesigned
                  category={category}
                  index={index}
                  onPress={() => handleCategoryPress(category)}
                  onOpenInMap={() => {
                    // Navigate to map with category filter
                    router.push({
                      pathname: '/tabs',
                      params: {
                        filterUserId: userId,
                        filterUsername: profile?.username || '',
                        categoryId: category.id,
                        categoryName: category.name,
                      },
                    });
                  }}
                  onEdit={
                    isOwnProfile && category.name.toLowerCase() !== 'general'
                      ? () => {
                          setCategoryToEdit(category);
                          setEditCategoryName(category.name);
                          setShowEditCategoryModal(true);
                        }
                      : undefined
                  }
                  onDelete={
                    isOwnProfile && category.name.toLowerCase() !== 'general'
                      ? () => {
                          setCategoryToDelete(category);
                          setShowDeleteCategoryModal(true);
                        }
                      : undefined
                  }
                />
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* Private Profile Message - show when profile is private and viewer can't see content */}
      {!canViewStats && (
        <View style={[styles.privateProfileContainer, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
          <Text style={styles.privateProfileIcon}>🔒</Text>
          <Text style={[styles.privateProfileTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
            This Profile is Private
          </Text>
          <Text style={[styles.privateProfileText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
            Add {profile.display_name || profile.username} as a friend to see their blips and categories.
          </Text>
        </View>
      )}

      {/* Sorting and Map Controls - only show if can view stats */}
      {canViewStats && (
      <View style={[styles.controlsContainer, { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }]}>
        <View style={styles.sortingContainer}>
          <Text style={[styles.allLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>All</Text>
          <TouchableOpacity
            style={[styles.sortButton, { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' }]}
            onPress={() => {
              const options = ['Nearest', 'Furthest', 'Most Liked', 'Newest'];
              const currentIndex = options.findIndex(opt => opt.toLowerCase().replace(' ', '_') === sortBy);

              if (Platform.OS === 'ios') {
                ActionSheetIOS.showActionSheetWithOptions(
                  {
                    options: ['Cancel', ...options],
                    cancelButtonIndex: 0,
                  },
                  (buttonIndex) => {
                    if (buttonIndex > 0) {
                      const selected = options[buttonIndex - 1].toLowerCase().replace(' ', '_') as any;
                      setSortBy(selected);
                    }
                  }
                );
              } else {
                Alert.alert(
                  'Sort by',
                  '',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    ...options.map(opt => ({
                      text: opt,
                      onPress: () => setSortBy(opt.toLowerCase().replace(' ', '_') as any)
                    }))
                  ]
                );
              }
            }}
          >
            <Text style={[styles.sortButtonText, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
              {sortBy === 'newest' ? 'Newest' :
               sortBy === 'nearest' ? 'Nearest' :
               sortBy === 'furthest' ? 'Furthest' :
               'Most Liked'}
            </Text>
            <Text style={[styles.sortButtonIcon, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>▼</Text>
          </TouchableOpacity>
        </View>

        {/* View all Blips on map - only show for other users' profiles */}
        {!isOwnProfile && (
          <TouchableOpacity style={styles.mapButton} onPress={handleViewOnMap}>
            <Text style={styles.mapButtonIcon}>🗺️</Text>
            <Text style={styles.mapButtonText}>View all Blips on map</Text>
          </TouchableOpacity>
        )}

        {/* Scheduled Blips button - only show on own profile */}
        {isOwnProfile && (
          <TouchableOpacity
            style={[styles.mapButton, { marginTop: 12 }]}
            onPress={() => router.push('/scheduled-blips')}
          >
            <Text style={styles.mapButtonIcon}>📅</Text>
            <Text style={styles.mapButtonText}>Scheduled Blips</Text>
          </TouchableOpacity>
        )}
      </View>
      )}
    </>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            router.back();
          }}
          activeOpacity={0.7}
        >
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>
            @{profile.username}
          </Text>
          {profile.is_verified && (
            <View style={styles.headerVerifiedBadge}>
              <Text style={styles.verifiedIcon}>✓</Text>
            </View>
          )}
        </View>
        {isOwnProfile ? (
          <TouchableOpacity
            style={styles.menuButton}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              router.push('/settings');
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.menuIcon}>⚙</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            style={styles.menuButton}
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              handleMenuPress();
            }}
            activeOpacity={0.7}
          >
            <Text style={styles.menuIcon}>⋮</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* FlatList with virtualization for memory efficiency */}
      <FlatList
        data={sortedBlips}
        renderItem={renderBlipItem}
        keyExtractor={(item) => item.id}
        numColumns={2}
        columnWrapperStyle={styles.blipsGrid}
        ListHeaderComponent={ListHeaderComponent}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={true}
        maxToRenderPerBatch={6}
        windowSize={5}
        initialNumToRender={4}
        contentContainerStyle={styles.flatListContent}
      />

      {/* Report Modal */}
      <Modal
        visible={showReportModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowReportModal(false)}
      >
        <View style={styles.reportModalOverlay}>
          <View style={[
            styles.reportModalContent,
            { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }
          ]}>
            <View style={styles.reportModalHeader}>
              <Text style={[styles.reportModalTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Report this profile
              </Text>
              <TouchableOpacity
                style={styles.reportModalClose}
                onPress={() => {
                  setShowReportModal(false);
                  setReportReason(null);
                  setReportDetails('');
                }}
              >
                <Text style={[styles.reportModalCloseText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.reportModalBody}>
              <Text style={[styles.reportLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Select a reason:
              </Text>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' },
                  reportReason === 'Fake account' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Fake account')}
              >
                <Text style={[
                  styles.reportReasonText,
                  { color: isDarkMode ? '#E0E0E0' : '#333' },
                  reportReason === 'Fake account' && styles.reportReasonTextSelected
                ]}>
                  Fake account
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' },
                  reportReason === 'Impersonating' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Impersonating')}
              >
                <Text style={[
                  styles.reportReasonText,
                  { color: isDarkMode ? '#E0E0E0' : '#333' },
                  reportReason === 'Impersonating' && styles.reportReasonTextSelected
                ]}>
                  Impersonating
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' },
                  reportReason === 'Inappropriate posts' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Inappropriate posts')}
              >
                <Text style={[
                  styles.reportReasonText,
                  { color: isDarkMode ? '#E0E0E0' : '#333' },
                  reportReason === 'Inappropriate posts' && styles.reportReasonTextSelected
                ]}>
                  Inappropriate posts
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  { backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5' },
                  reportReason === 'Other' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Other')}
              >
                <Text style={[
                  styles.reportReasonText,
                  { color: isDarkMode ? '#E0E0E0' : '#333' },
                  reportReason === 'Other' && styles.reportReasonTextSelected
                ]}>
                  Other
                </Text>
              </TouchableOpacity>

              <Text style={[styles.reportLabel, { marginTop: 20, color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Add more details:
              </Text>
              <TextInput
                style={[
                  styles.reportDetailsInput,
                  {
                    backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
                    color: isDarkMode ? '#FFFFFF' : '#333'
                  }
                ]}
                placeholder="Optional: Provide additional context..."
                placeholderTextColor={isDarkMode ? '#666' : '#999'}
                value={reportDetails}
                onChangeText={setReportDetails}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
            </ScrollView>

            <TouchableOpacity
              style={[
                styles.reportSubmitButton,
                !reportReason && styles.reportSubmitButtonDisabled
              ]}
              onPress={handleSubmitReport}
              disabled={!reportReason}
            >
              <Text style={styles.reportSubmitButtonText}>Submit Report</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Edit Display Name Modal (Android) */}
      <Modal
        visible={showEditDisplayNameModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowEditDisplayNameModal(false)}
      >
        <View style={styles.reportModalOverlay}>
          <View style={[
            styles.reportModalContent,
            { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }
          ]}>
            <View style={styles.reportModalHeader}>
              <Text style={[styles.reportModalTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Edit Display Name
              </Text>
              <TouchableOpacity
                style={styles.reportModalClose}
                onPress={() => setShowEditDisplayNameModal(false)}
              >
                <Text style={[styles.reportModalCloseText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ paddingVertical: 20 }}>
              <Text style={[styles.reportLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Enter your display name:
              </Text>
              <TextInput
                style={[
                  styles.reportDetailsInput,
                  {
                    minHeight: 50,
                    backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
                    color: isDarkMode ? '#FFFFFF' : '#333'
                  }
                ]}
                placeholder="Display name"
                placeholderTextColor={isDarkMode ? '#666' : '#999'}
                value={newDisplayName}
                onChangeText={setNewDisplayName}
                autoFocus
              />
            </View>

            <TouchableOpacity
              style={[
                styles.reportSubmitButton,
                !newDisplayName.trim() && styles.reportSubmitButtonDisabled
              ]}
              onPress={() => saveDisplayName(newDisplayName)}
              disabled={!newDisplayName.trim()}
            >
              <Text style={styles.reportSubmitButtonText}>Save</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Add Category Modal */}
      <Modal
        visible={showAddCategoryModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowAddCategoryModal(false)}
      >
        <View style={styles.reportModalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ width: '85%' }}
          >
            <View style={[
              styles.reportModalContent,
              { backgroundColor: isDarkMode ? '#2A2A2A' : '#fff' }
            ]}>
            <View style={styles.reportModalHeader}>
              <Text style={[styles.reportModalTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Add Category
              </Text>
              <TouchableOpacity
                style={styles.reportModalClose}
                onPress={() => {
                  setShowAddCategoryModal(false);
                  setNewCategoryName('');
                  setNewCategoryIcon('📁');
                  setNewCategoryColor(CATEGORY_COLORS[0].primary);
                }}
              >
                <Text style={[styles.reportModalCloseText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.reportModalBody}>
              <Text style={[styles.reportLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Category Name:
              </Text>
              <TextInput
                style={[
                  styles.reportDetailsInput,
                  {
                    minHeight: 50,
                    marginBottom: 16,
                    backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
                    color: isDarkMode ? '#FFFFFF' : '#333'
                  }
                ]}
                placeholder="Enter category name"
                placeholderTextColor={isDarkMode ? '#666' : '#999'}
                value={newCategoryName}
                onChangeText={setNewCategoryName}
                autoFocus
              />

              <Text style={[styles.reportLabel, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Color:
              </Text>
              <View style={styles.colorPickerContainer}>
                {CATEGORY_COLORS.map((colorScheme) => (
                  <TouchableOpacity
                    key={colorScheme.primary}
                    style={[
                      styles.colorButton,
                      { backgroundColor: colorScheme.primary },
                      newCategoryColor === colorScheme.primary && styles.colorButtonSelected
                    ]}
                    onPress={() => {
                      setNewCategoryColor(colorScheme.primary);
                      setCustomHexInput(''); // Clear custom input when preset is selected
                    }}
                  />
                ))}
              </View>

              <Text style={[styles.reportLabel, { marginTop: 16, color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Or enter a custom color:
              </Text>
              <View style={styles.customColorContainer}>
                <TextInput
                  style={[
                    styles.customColorInput,
                    {
                      backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
                      color: isDarkMode ? '#FFFFFF' : '#333'
                    }
                  ]}
                  placeholder="#RRGGBB"
                  placeholderTextColor={isDarkMode ? '#666' : '#999'}
                  value={customHexInput}
                  onChangeText={handleCustomHexInput}
                  maxLength={7}
                  autoCapitalize="characters"
                />
                <View style={[styles.colorPreview, { backgroundColor: newCategoryColor }]} />
              </View>
            </ScrollView>

            <TouchableOpacity
              style={[
                styles.reportSubmitButton,
                !newCategoryName.trim() && styles.reportSubmitButtonDisabled
              ]}
              onPress={handleAddCategory}
              disabled={!newCategoryName.trim()}
            >
              <Text style={styles.reportSubmitButtonText}>Create Category</Text>
            </TouchableOpacity>
          </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Delete Category Confirmation Modal */}
      <Modal
        visible={showDeleteCategoryModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowDeleteCategoryModal(false)}
      >
        <View style={styles.reportModalOverlay}>
          <View style={[
            styles.reportModalContent,
            {
              maxHeight: '40%',
              backgroundColor: isDarkMode ? '#2A2A2A' : '#fff'
            }
          ]}>
            <View style={styles.reportModalHeader}>
              <Text style={[styles.reportModalTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Delete Category
              </Text>
              <TouchableOpacity
                style={styles.reportModalClose}
                onPress={() => {
                  setShowDeleteCategoryModal(false);
                  setCategoryToDelete(null);
                }}
              >
                <Text style={[styles.reportModalCloseText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                  ✕
                </Text>
              </TouchableOpacity>
            </View>

            <View style={{ paddingVertical: 20 }}>
              <Text style={[styles.deleteConfirmText, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                Are you sure you want to delete "{categoryToDelete?.name}"?
              </Text>
              <Text style={[styles.deleteWarningText, { color: isDarkMode ? '#A0A0A0' : '#666' }]}>
                All blips in this category will be moved to General.
              </Text>
            </View>

            <View style={styles.deleteModalButtons}>
              <TouchableOpacity
                style={[styles.reportSubmitButton, styles.cancelButton]}
                onPress={() => {
                  setShowDeleteCategoryModal(false);
                  setCategoryToDelete(null);
                }}
              >
                <Text style={[styles.reportSubmitButtonText, styles.cancelButtonText]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.reportSubmitButton, styles.deleteButton]}
                onPress={handleDeleteCategory}
              >
                <Text style={styles.reportSubmitButtonText}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Edit Category Modal */}
      <Modal
        visible={showEditCategoryModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowEditCategoryModal(false)}
      >
        <View style={styles.reportModalOverlay}>
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ width: '85%' }}
          >
            <View style={[
              styles.reportModalContent,
              {
                maxHeight: '50%',
                backgroundColor: isDarkMode ? '#2A2A2A' : '#fff'
              }
            ]}>
              <View style={styles.reportModalHeader}>
                <Text style={[styles.reportModalTitle, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                  Edit Category
                </Text>
                <TouchableOpacity
                  style={styles.reportModalClose}
                  onPress={() => {
                    setShowEditCategoryModal(false);
                    setCategoryToEdit(null);
                    setEditCategoryName('');
                  }}
                >
                  <Text style={styles.reportModalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <View style={{ paddingVertical: 20 }}>
                <Text style={[styles.deleteConfirmText, { color: isDarkMode ? '#FFFFFF' : '#333' }]}>
                  Enter a new name for "{categoryToEdit?.name}":
                </Text>

                <TextInput
                  style={[
                    styles.reportDetailsInput,
                    {
                      backgroundColor: isDarkMode ? '#1A1A1A' : '#F5F5F5',
                      color: isDarkMode ? '#FFFFFF' : '#333',
                      marginTop: 16,
                      borderWidth: 1,
                      borderColor: isDarkMode ? '#444' : '#E0E0E0',
                    }
                  ]}
                  value={editCategoryName}
                  onChangeText={setEditCategoryName}
                  placeholder="Category name"
                  placeholderTextColor={isDarkMode ? '#666' : '#999'}
                  autoFocus
                  maxLength={30}
                />
              </View>

              <View style={styles.deleteModalButtons}>
                <TouchableOpacity
                  style={[styles.reportSubmitButton, styles.cancelButton]}
                  onPress={() => {
                    setShowEditCategoryModal(false);
                    setCategoryToEdit(null);
                    setEditCategoryName('');
                  }}
                >
                  <Text style={[styles.reportSubmitButtonText, styles.cancelButtonText]}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.reportSubmitButton]}
                  onPress={handleEditCategory}
                  disabled={!editCategoryName.trim()}
                >
                  <Text style={styles.reportSubmitButtonText}>Save</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Announcement Modal */}
      <AnnouncementModal
        userId={userId}
        visible={showAnnouncementModal}
        onClose={() => {
          setShowAnnouncementModal(false);
          // Re-check active announcement status after modal closes
          // (in case user deleted their announcement)
          checkActiveAnnouncement();
        }}
      />

      {/* Visibility Choice Modal - shown after recording */}
      <VisibilityChoiceModal
        visible={showVisibilityModal}
        onSelectVisibility={(visibility) => {
          // This will be called after recording is complete
          // The camera screen should handle posting the announcement with the selected visibility
          setShowVisibilityModal(false);
          logger.log('Selected visibility:', visibility);
        }}
        onCancel={() => setShowVisibilityModal(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0A',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 16,
    backgroundColor: 'transparent',
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  backButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  backIcon: {
    fontSize: 24,
    color: '#FFFFFF',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  headerVerifiedBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#5B7FFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuButton: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  menuIcon: {
    fontSize: 24,
    color: '#FFFFFF',
  },
  content: {
    flex: 1,
  },
  profileSection: {
    backgroundColor: 'transparent',
    paddingHorizontal: 20,
    paddingTop: 120,
    paddingBottom: 28,
  },
  profileHeaderGradient: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 320,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
  },
  profileHeaderOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'center',
    marginBottom: 24,
    gap: 20,
  },
  statItem: {
    alignItems: 'center',
    minWidth: 90,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 107, 157, 0.25)',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 6,
  },
  statNumber: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 4,
    textShadowColor: 'rgba(255, 107, 157, 0.3)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  statLabel: {
    fontSize: 13,
    color: '#A0A0A0',
    marginTop: 2,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  avatarContainer: {
    position: 'relative',
    marginTop: -8,
  },
  avatar: {
    width: 110,
    height: 110,
    borderRadius: 55,
    backgroundColor: '#1A1A1A',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#FF6B9D',
    overflow: 'hidden',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 10,
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    fontSize: 42,
    color: '#FFFFFF',
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.3)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  verifiedBadgeInner: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#0A0A0A',
    shadowColor: '#5B7FFF',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.7,
    shadowRadius: 12,
    elevation: 10,
  },
  verifiedIcon: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  editAvatarButton: {
    position: 'absolute',
    bottom: 2,
    right: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FF6B9D',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#0A0A0A',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 8,
  },
  editIconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  editAvatarIcon: {
    fontSize: 18,
    color: '#FFFFFF',
  },
  addAnnouncementButton: {
    position: 'absolute',
    top: 2,
    left: 2,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#5B7FFF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#0A0A0A',
    shadowColor: '#5B7FFF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 8,
  },
  addAnnouncementButtonDisabled: {
    opacity: 0.5,
    shadowColor: '#666',
    shadowOpacity: 0.3,
  },
  addAnnouncementIconContainer: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addAnnouncementIcon: {
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: 'bold',
    marginTop: -2,
  },
  displayName: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 6,
    marginTop: 20,
    textShadowColor: 'rgba(0, 0, 0, 0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  locationRow: {
    alignSelf: 'center',
    marginBottom: 16,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  locationGradientBg: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 157, 0.3)',
  },
  locationIcon: {
    fontSize: 12,
  },
  locationIconGradient: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  locationText: {
    fontSize: 14,
    color: '#E0E0E0',
    fontWeight: '600',
    marginLeft: 8,
    letterSpacing: 0.3,
  },
  bio: {
    fontSize: 15,
    color: '#E0E0E0',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 24,
    paddingHorizontal: 12,
    fontWeight: '400',
  },
  totalBlipsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    paddingVertical: 18,
    paddingHorizontal: 28,
    backgroundColor: 'rgba(255, 107, 157, 0.15)',
    borderRadius: 20,
    marginBottom: 24,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 107, 157, 0.4)',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 6,
  },
  totalBlipsNumber: {
    fontSize: 32,
    fontWeight: '800',
    color: '#FF6B9D',
    textShadowColor: 'rgba(255, 107, 157, 0.5)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  totalBlipsLabel: {
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  followButtonWrapper: {
    flex: 1,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
  followButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  followButtonIcon: {
    fontSize: 18,
  },
  followButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  addFriendButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 28,
    paddingVertical: 15,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  addFriendIcon: {
    fontSize: 18,
  },
  addFriendText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  addFriendButtonRequested: {
    backgroundColor: 'rgba(76, 175, 80, 0.15)',
    borderColor: '#4CAF50',
  },
  addFriendTextRequested: {
    color: '#4CAF50',
  },
  messageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 28,
    paddingVertical: 15,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  messageIcon: {
    fontSize: 18,
  },
  messageText: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  categoriesSection: {
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 20,
    paddingVertical: 28,
    marginTop: 0,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 107, 157, 0.15)',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
  },
  categoriesTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 20,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  categoriesGrid: {
    flexDirection: 'column',
  },
  categoriesScrollContent: {
    paddingRight: 20,
  },
  controlsContainer: {
    backgroundColor: '#1A1A1A',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 16,
    marginTop: 0,
    gap: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  sortingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  allLabel: {
    fontSize: 18,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  sortButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  sortButtonText: {
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '600',
  },
  sortButtonIcon: {
    fontSize: 12,
    color: '#A0A0A0',
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 107, 157, 0.15)',
    borderWidth: 1,
    borderColor: '#FF6B9D',
    paddingVertical: 14,
    borderRadius: 28,
    gap: 8,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  mapButtonIcon: {
    fontSize: 18,
  },
  mapButtonText: {
    color: '#FF6B9D',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  flatListContent: {
    paddingBottom: 24,
  },
  blipsGrid: {
    paddingHorizontal: 16,
    gap: 16,
    marginTop: 16,
  },
  blipCardWrapper: {
    flex: 1,
    maxWidth: '50%',
  },
  blipCard: {
    width: '100%',
    backgroundColor: '#1A1A1A',
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  blipLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  blipLocationIcon: {
    fontSize: 12,
  },
  blipLocationText: {
    fontSize: 12,
    color: '#A0A0A0',
    fontWeight: '600',
  },
  blipThumbnail: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#000',
    position: 'relative',
  },
  video: {
    width: '100%',
    height: '100%',
  },
  blurOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  thumbnail: {
    width: '100%',
    height: '100%',
  },
  thumbnailPlaceholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#333',
  },
  blipOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
  },
  blipBadgeIcon: {
    fontSize: 32,
  },
  blipBadgeText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: 8,
  },
  playIconOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  playIcon: {
    fontSize: 48,
    color: '#fff',
  },
  blipStatsContainer: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
  },
  blipStatsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  blipStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  blipStatIcon: {
    fontSize: 13,
  },
  blipStatText: {
    fontSize: 12,
    color: '#A0A0A0',
    fontWeight: '700',
  },
  blipTitle: {
    fontSize: 14,
    color: '#FFFFFF',
    paddingHorizontal: 12,
    paddingBottom: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
    backgroundColor: '#0A0A0A',
  },
  loadingText: {
    color: '#E0E0E0',
    fontSize: 18,
    fontWeight: '600',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    gap: 20,
    backgroundColor: '#0A0A0A',
  },
  errorIcon: {
    fontSize: 72,
  },
  errorText: {
    color: '#A0A0A0',
    fontSize: 17,
    textAlign: 'center',
    lineHeight: 26,
    fontWeight: '500',
  },
  privateProfileContainer: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
    marginHorizontal: 16,
    borderRadius: 12,
    gap: 12,
  },
  privateProfileIcon: {
    fontSize: 64,
  },
  privateProfileTitle: {
    fontSize: 20,
    fontWeight: '600',
    textAlign: 'center',
  },
  privateProfileText: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 36,
    paddingVertical: 16,
    borderRadius: 28,
    marginTop: 12,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  previewContainer: {
    flex: 1,
    backgroundColor: '#000',
  },
  previewVideo: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  previewBlurOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  // Report Modal styles
  reportModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reportModalContent: {
    backgroundColor: '#1A1A1A',
    borderRadius: 24,
    width: '85%',
    maxHeight: '70%',
    padding: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 24,
    elevation: 12,
  },
  reportModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  reportModalTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  reportModalClose: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 18,
  },
  reportModalCloseText: {
    fontSize: 24,
    color: '#A0A0A0',
  },
  reportModalBody: {
    maxHeight: 400,
  },
  reportLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 16,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  reportReasonButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingVertical: 16,
    paddingHorizontal: 18,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  reportReasonButtonSelected: {
    backgroundColor: 'rgba(255, 107, 157, 0.15)',
    borderColor: '#FF6B9D',
  },
  reportReasonText: {
    fontSize: 16,
    color: '#E0E0E0',
    fontWeight: '600',
  },
  reportReasonTextSelected: {
    color: '#FF6B9D',
    fontWeight: '800',
  },
  reportDetailsInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    color: '#FFFFFF',
    minHeight: 120,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    textAlignVertical: 'top',
  },
  reportSubmitButton: {
    backgroundColor: '#FF6B9D',
    paddingVertical: 16,
    borderRadius: 28,
    alignItems: 'center',
    marginTop: 12,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  reportSubmitButtonDisabled: {
    backgroundColor: '#666',
    opacity: 0.5,
  },
  reportSubmitButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  // Category management styles
  categoriesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  addCategoryButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 8,
    elevation: 6,
  },
  addCategoryButtonGradient: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 20,
  },
  addCategoryIcon: {
    fontSize: 22,
    color: '#fff',
    fontWeight: 'bold',
  },
  categoryFilterIndicator: {
    marginBottom: 20,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  categoryFilterGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.4)',
  },
  categoryFilterText: {
    fontSize: 15,
    color: '#FFFFFF',
    fontWeight: '700',
    flex: 1,
    marginLeft: 4,
    letterSpacing: 0.3,
  },
  categoryFilterClear: {
    borderRadius: 18,
    overflow: 'hidden',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.5,
    shadowRadius: 6,
    elevation: 4,
  },
  categoryFilterClearGradient: {
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 18,
  },
  categoryFilterClearText: {
    fontSize: 13,
    color: '#fff',
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  categoryCardWrapper: {
    width: '100%',
    marginBottom: 12,
  },
  categoryCardActive: {
    transform: [{ scale: 0.95 }],
    opacity: 0.8,
  },
  iconPickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 16,
  },
  iconButton: {
    width: 50,
    height: 50,
    borderRadius: 8,
    backgroundColor: '#F5F5F5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  iconButtonSelected: {
    backgroundColor: '#FFE8F0',
    borderColor: '#FF6B9D',
  },
  iconButtonText: {
    fontSize: 24,
  },
  colorPickerContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  colorButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: 'transparent',
  },
  colorButtonSelected: {
    borderColor: '#333',
    borderWidth: 3,
  },
  customColorContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  customColorInput: {
    flex: 1,
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: '#333',
    fontWeight: '600',
    minHeight: 50,
  },
  colorPreview: {
    width: 50,
    height: 50,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: '#DDD',
  },
  deleteConfirmText: {
    fontSize: 16,
    color: '#333',
    fontWeight: '600',
    textAlign: 'center',
    marginBottom: 12,
  },
  deleteWarningText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
  deleteModalButtons: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 10,
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#E0E0E0',
  },
  cancelButtonText: {
    color: '#333',
  },
  deleteButton: {
    flex: 1,
    backgroundColor: '#E74C3C',
  },
  // === Modern Profile Redesign Styles ===
  profileHeaderAccent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
    backgroundColor: 'rgba(255, 107, 157, 0.8)',
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.9,
    shadowRadius: 16,
  },

  // Multi-layer avatar glow effects
  avatarGlowOuter: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: '#FF6B9D',
    opacity: 0.15,
    top: -15,
    left: -15,
  },
  avatarGlowMiddle: {
    position: 'absolute',
    width: 125,
    height: 125,
    borderRadius: 62.5,
    backgroundColor: '#C44FB3',
    opacity: 0.2,
    top: -7.5,
    left: -7.5,
    shadowColor: '#C44FB3',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
  },
  avatarGlowInner: {
    position: 'absolute',
    width: 118,
    height: 118,
    borderRadius: 59,
    backgroundColor: '#8B5CF6',
    opacity: 0.25,
    top: -4,
    left: -4,
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.7,
    shadowRadius: 16,
  },

  avatarPlaceholderGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },

  // Enhanced verified badge glow
  verifiedBadgeGlow: {
    position: 'absolute',
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#5B7FFF',
    opacity: 0.25,
    top: -4,
    left: -4,
  },
  verifiedBadgeGlowPulse: {
    position: 'absolute',
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#5B7FFF',
    opacity: 0.4,
    top: -2,
    left: -2,
    shadowColor: '#5B7FFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 20,
  },

  locationIconContainer: {
    overflow: 'hidden',
  },

  categoriesTitleWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  categoriesIconAccent: {
    width: 5,
    height: 28,
    borderRadius: 2.5,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 12,
    elevation: 5,
  },
  categoryActiveDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#8B5CF6',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
    marginLeft: 8,
  },
  categoryFilterDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#8B5CF6',
    shadowColor: '#8B5CF6',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 6,
  },

  // Visibility Choice Modal Styles
  visibilityModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  visibilityModalContainer: {
    width: width - 48,
    backgroundColor: '#1A1A1A',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  visibilityModalHeader: {
    marginBottom: 24,
    alignItems: 'center',
  },
  visibilityModalTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },
  visibilityModalSubtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
  },
  visibilityOptionsContainer: {
    gap: 16,
    marginBottom: 24,
  },
  visibilityOption: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 5,
  },
  visibilityOptionGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 20,
    gap: 16,
  },
  visibilityIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  visibilityIcon: {
    fontSize: 28,
  },
  visibilityTextContainer: {
    flex: 1,
  },
  visibilityOptionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  visibilityOptionDescription: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.8)',
  },
  visibilityArrow: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  visibilityArrowIcon: {
    fontSize: 18,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  visibilityCancelButton: {
    padding: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  visibilityCancelText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.7)',
  },

});
