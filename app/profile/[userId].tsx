import React, { useEffect, useState, useRef, useMemo } from 'react';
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
} from 'react-native';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { BlurView } from 'expo-blur';
import Constants from 'expo-constants';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { uploadProfileImage } from '../../lib/services/storage';
import { getBlipLikes } from '../../lib/services/blips';
import { getOrCreateConversation } from '../../lib/services/messages';
import { logger } from '@/lib/utils/logger';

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

// BlipCard component with thumbnail preview and peak functionality
function BlipCard({ blip, isOwnProfile }: { blip: UserBlip; isOwnProfile: boolean }) {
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
          blipLatitude: blip.latitude,
          blipLongitude: blip.longitude,
          distance: '0',
          viewCount: blip.views_count || 0,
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

        {/* Stats: Likes and Views */}
        <View style={styles.blipStats}>
          <View style={styles.blipStat}>
            <Text style={styles.blipStatIcon}>❤️</Text>
            <Text style={styles.blipStatText}>{formatCount(blip.likes_count || 0)}</Text>
          </View>
          <View style={styles.blipStat}>
            <Text style={styles.blipStatIcon}>💬</Text>
            <Text style={styles.blipStatText}>{formatCount(blip.views_count || 0)}</Text>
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
}

interface UserProfile {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  location?: string;
  is_verified?: boolean;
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
}

export default function ProfileScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const { user: currentUser, isAdmin } = useAuth();
  const userId = params.userId as string;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [blips, setBlips] = useState<UserBlip[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [friendsCount, setFriendsCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [areFriends, setAreFriends] = useState(false);
  const [sortBy, setSortBy] = useState<'nearest' | 'furthest' | 'most_liked' | 'newest'>('newest');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Report modal state
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState<'Fake account' | 'Impersonating' | 'Inappropriate posts' | 'Other' | null>(null);
  const [reportDetails, setReportDetails] = useState('');

  // Edit display name modal state (for Android)
  const [showEditDisplayNameModal, setShowEditDisplayNameModal] = useState(false);
  const [newDisplayName, setNewDisplayName] = useState('');

  // Log auth state
  useEffect(() => {
    logger.log('🔐 Current user:', currentUser?.id);
    logger.log('🆔 Requested userId:', userId);
  }, [currentUser, userId]);

  useEffect(() => {
    loadProfileData();
    getUserLocation();
  }, [userId]);

  const getUserLocation = async () => {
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
  };

  const loadProfileData = async () => {
    logger.log('🔐 Loading profile for userId:', userId);
    setIsLoading(true);
    setLoadError(null);

    try {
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
        }));
        setBlips(blipsWithLocation);

        // Get Google Maps API key
        const apiKey = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

        // OPTIMIZED: Batch geocoding and deduplicate coordinates
        (async () => {
          try {
            // Step 1: Get all likes counts in parallel (non-blocking)
            const likesPromises = blipsData.map(blip => getBlipLikes(blip.id));
            const likesResults = await Promise.all(likesPromises);
            const likesMap = new Map(blipsData.map((blip, i) => [blip.id, likesResults[i].count]));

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

            // Step 4: Update all blips with cached location names and likes
            setBlips(prev => {
              return prev.map(blip => {
                const coordKey = `${blip.latitude.toFixed(3)},${blip.longitude.toFixed(3)}`;
                return {
                  ...blip,
                  likes_count: likesMap.get(blip.id) || 0,
                  location_name: coordsCache.get(coordKey) || 'Unknown Location',
                };
              });
            });
          } catch (error) {
            logger.error('Error in background loading:', error);
          }
        })();
      }

      // Load followers count
      const { count: followersCount } = await supabase
        .from('followers')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', userId);

      setFollowersCount(followersCount || 0);

      // Load actual friends count using RPC function (bypasses RLS for public viewing)
      const { data: friendsCount, error: friendsError } = await supabase
        .rpc('get_friends_count', { target_user_id: userId });

      if (friendsError) {
        logger.error('❌ Error loading friends count:', friendsError);
        setFriendsCount(0);
      } else {
        setFriendsCount(friendsCount || 0);
      }

      // Check if current user follows this profile
      if (currentUser) {
        const { data: followData } = await supabase
          .from('followers')
          .select('id')
          .eq('follower_id', currentUser.id)
          .eq('following_id', userId)
          .single();

        setIsFollowing(!!followData);

        // Check if friend request was sent (pending)
        const { data: friendRequestData } = await supabase
          .from('friend_requests')
          .select('id')
          .eq('sender_id', currentUser.id)
          .eq('receiver_id', userId)
          .eq('status', 'pending')
          .single();

        setFriendRequestSent(!!friendRequestData);

        // Check if they are already friends (accepted request from either direction)
        const { data: acceptedFriendData } = await supabase
          .from('friend_requests')
          .select('id')
          .or(`and(sender_id.eq.${currentUser.id},receiver_id.eq.${userId}),and(sender_id.eq.${userId},receiver_id.eq.${currentUser.id})`)
          .eq('status', 'accepted')
          .maybeSingle();

        setAreFriends(!!acceptedFriendData);
      }

      // CRITICAL FIX: Always set isLoading to false when done
      setIsLoading(false);
    } catch (error) {
      logger.error('❌ Unexpected error loading profile:', error);
      setLoadError('An unexpected error occurred. Please try again.');
      setIsLoading(false);
    }
  };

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
      // Send friend request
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
            onPress: async (displayName) => {
              await saveDisplayName(displayName || '');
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
        // Other user's profile - show Report
        ActionSheetIOS.showActionSheetWithOptions(
          {
            options: ['Cancel', 'Report this profile'],
            destructiveButtonIndex: 1,
            cancelButtonIndex: 0,
          },
          (buttonIndex) => {
            if (buttonIndex === 1) {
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
          style: 'destructive',
          onPress: handleLogout,
        });

        Alert.alert('Menu', 'Choose an option', androidOptions);
      } else{
        Alert.alert(
          'Menu',
          'Choose an option',
          [
            { text: 'Cancel', style: 'cancel' },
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
    } catch (error) {
      logger.error('Error uploading avatar:', error);
      Alert.alert('Error', 'Failed to update profile picture. Please try again.');
    }
  };

  // Sort blips based on selected option - MUST be before any conditional returns
  const sortedBlips = useMemo(() => {
    const blipsCopy = [...blips];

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
  }, [blips, sortBy, userLocation]);

  // Show loading state with proper UI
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
          <Text style={styles.loadingText}>Loading profile...</Text>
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
            onPress={() => loadProfileData()}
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
    return (
      <View style={[styles.blipCardWrapper, isLeftColumn && { marginRight: 8 }]}>
        <BlipCard blip={item} isOwnProfile={isOwnProfile} />
      </View>
    );
  };

  // Header component for FlatList
  const ListHeaderComponent = () => (
    <>
      {/* Profile Info */}
      <View style={styles.profileSection}>
          <View style={styles.statsRow}>
            <TouchableOpacity style={styles.statItem}>
              <Text style={styles.statNumber}>{formatCount(followersCount)}</Text>
              <Text style={styles.statLabel}>Followers</Text>
            </TouchableOpacity>

            <View style={styles.avatarContainer}>
              <View style={styles.avatar}>
                {profile.avatar_url ? (
                  <Image source={{ uri: profile.avatar_url }} style={styles.avatarImage} />
                ) : (
                  <Text style={styles.avatarPlaceholder}>
                    {profile.display_name?.charAt(0).toUpperCase() || profile.username.charAt(0).toUpperCase()}
                  </Text>
                )}
              </View>

              {/* Verified badge - only show for verified users */}
              {profile.is_verified && (
                <View style={styles.verifiedBadge}>
                  <Text style={styles.verifiedIcon}>✓</Text>
                </View>
              )}

              {/* Edit button - only show on own profile */}
              {isOwnProfile && (
                <TouchableOpacity style={styles.editAvatarButton} onPress={handleEditAvatar}>
                  <View style={styles.editIconContainer}>
                    <Text style={styles.editAvatarIcon}>✎</Text>
                  </View>
                </TouchableOpacity>
              )}
            </View>

            <TouchableOpacity
              style={styles.statItem}
              onPress={() => router.push({
                pathname: '/friends-list',
                params: { userId: userId }
              })}
            >
              <Text style={styles.statNumber}>{formatCount(friendsCount)}</Text>
              <Text style={styles.statLabel}>Friends</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.displayName}>
            {profile.display_name || profile.username}
          </Text>

          {profile.location && (
            <View style={styles.locationRow}>
              <Text style={styles.locationIcon}>📍</Text>
              <Text style={styles.locationText}>{profile.location}</Text>
            </View>
          )}

          {profile.bio && (
            <Text style={styles.bio}>{profile.bio}</Text>
          )}

          {/* Action Buttons */}
          {!isOwnProfile && (
            <View style={styles.actionButtons}>
              <TouchableOpacity onPress={handleFollow} style={styles.followButtonWrapper}>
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
                onPress={handleAddFriend}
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
            <TouchableOpacity style={styles.messageButton} onPress={handleMessage}>
              <Text style={styles.messageIcon}>💬</Text>
              <Text style={styles.messageText}>Message</Text>
            </TouchableOpacity>
          )}
        </View>

      {/* Sorting and Map Controls */}
      <View style={styles.controlsContainer}>
        <View style={styles.sortingContainer}>
          <Text style={styles.allLabel}>All</Text>
          <TouchableOpacity
            style={styles.sortButton}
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
            <Text style={styles.sortButtonText}>
              {sortBy === 'newest' ? 'Newest' :
               sortBy === 'nearest' ? 'Nearest' :
               sortBy === 'furthest' ? 'Furthest' :
               'Most Liked'}
            </Text>
            <Text style={styles.sortButtonIcon}>▼</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.mapButton} onPress={handleViewOnMap}>
          <Text style={styles.mapButtonIcon}>🗺️</Text>
          <Text style={styles.mapButtonText}>View all Blips on map</Text>
        </TouchableOpacity>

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
    </>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={() => router.back()}>
          <Text style={styles.backIcon}>←</Text>
        </TouchableOpacity>
        <View style={styles.headerTitleContainer}>
          <Text style={styles.headerTitle}>@{profile.username}</Text>
          {profile.is_verified && (
            <View style={styles.headerVerifiedBadge}>
              <Text style={styles.verifiedIcon}>✓</Text>
            </View>
          )}
        </View>
        <TouchableOpacity style={styles.menuButton} onPress={handleMenuPress}>
          <Text style={styles.menuIcon}>⋮</Text>
        </TouchableOpacity>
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
          <View style={styles.reportModalContent}>
            <View style={styles.reportModalHeader}>
              <Text style={styles.reportModalTitle}>Report this profile</Text>
              <TouchableOpacity
                style={styles.reportModalClose}
                onPress={() => {
                  setShowReportModal(false);
                  setReportReason(null);
                  setReportDetails('');
                }}
              >
                <Text style={styles.reportModalCloseText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.reportModalBody}>
              <Text style={styles.reportLabel}>Select a reason:</Text>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  reportReason === 'Fake account' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Fake account')}
              >
                <Text style={[
                  styles.reportReasonText,
                  reportReason === 'Fake account' && styles.reportReasonTextSelected
                ]}>
                  Fake account
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  reportReason === 'Impersonating' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Impersonating')}
              >
                <Text style={[
                  styles.reportReasonText,
                  reportReason === 'Impersonating' && styles.reportReasonTextSelected
                ]}>
                  Impersonating
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  reportReason === 'Inappropriate posts' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Inappropriate posts')}
              >
                <Text style={[
                  styles.reportReasonText,
                  reportReason === 'Inappropriate posts' && styles.reportReasonTextSelected
                ]}>
                  Inappropriate posts
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.reportReasonButton,
                  reportReason === 'Other' && styles.reportReasonButtonSelected
                ]}
                onPress={() => setReportReason('Other')}
              >
                <Text style={[
                  styles.reportReasonText,
                  reportReason === 'Other' && styles.reportReasonTextSelected
                ]}>
                  Other
                </Text>
              </TouchableOpacity>

              <Text style={[styles.reportLabel, { marginTop: 20 }]}>Add more details:</Text>
              <TextInput
                style={styles.reportDetailsInput}
                placeholder="Optional: Provide additional context..."
                placeholderTextColor="#999"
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
          <View style={styles.reportModalContent}>
            <View style={styles.reportModalHeader}>
              <Text style={styles.reportModalTitle}>Edit Display Name</Text>
              <TouchableOpacity
                style={styles.reportModalClose}
                onPress={() => setShowEditDisplayNameModal(false)}
              >
                <Text style={styles.reportModalCloseText}>✕</Text>
              </TouchableOpacity>
            </View>

            <View style={{ paddingVertical: 20 }}>
              <Text style={styles.reportLabel}>Enter your display name:</Text>
              <TextInput
                style={[styles.reportDetailsInput, { minHeight: 50 }]}
                placeholder="Display name"
                placeholderTextColor="#999"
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
    alignItems: 'center',
  },
  backIcon: {
    fontSize: 24,
    color: '#333',
  },
  headerTitleContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  headerVerifiedBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#4A90E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuButton: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuIcon: {
    fontSize: 24,
    color: '#333',
  },
  content: {
    flex: 1,
  },
  profileSection: {
    backgroundColor: '#fff',
    paddingHorizontal: 20,
    paddingVertical: 24,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    gap: 40,
  },
  statItem: {
    alignItems: 'center',
    minWidth: 80,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
  },
  statLabel: {
    fontSize: 14,
    color: '#777',
    marginTop: 4,
  },
  avatarContainer: {
    position: 'relative',
  },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#ddd',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    overflow: 'hidden',
  },
  avatarImage: {
    width: '100%',
    height: '100%',
  },
  avatarPlaceholder: {
    fontSize: 32,
    color: '#888',
    fontWeight: 'bold',
  },
  verifiedBadge: {
    position: 'absolute',
    bottom: 0,
    right: -5,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#4A90E2',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
  },
  verifiedIcon: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  editAvatarButton: {
    position: 'absolute',
    bottom: 0,
    right: -5,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
  },
  editIconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  editAvatarIcon: {
    fontSize: 16,
    color: '#333',
  },
  displayName: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  locationIcon: {
    fontSize: 12,
    marginRight: 4,
  },
  locationText: {
    fontSize: 14,
    color: '#777',
  },
  bio: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: 20,
  },
  actionButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 12,
  },
  followButtonWrapper: {
    flex: 1,
    borderRadius: 25,
    overflow: 'hidden',
  },
  followButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  followButtonIcon: {
    fontSize: 16,
  },
  followButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  addFriendButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#ddd',
    borderRadius: 25,
    paddingVertical: 12,
    gap: 8,
  },
  addFriendIcon: {
    fontSize: 16,
  },
  addFriendText: {
    color: '#333',
    fontSize: 16,
    fontWeight: 'bold',
  },
  addFriendButtonRequested: {
    backgroundColor: '#E8F5E9',
    borderColor: '#4CAF50',
  },
  addFriendTextRequested: {
    color: '#4CAF50',
  },
  messageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#ddd',
    borderRadius: 25,
    paddingVertical: 12,
    gap: 8,
  },
  messageIcon: {
    fontSize: 16,
  },
  messageText: {
    color: '#333',
    fontSize: 16,
    fontWeight: '600',
  },
  controlsContainer: {
    backgroundColor: '#fff',
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    marginTop: 8,
    gap: 12,
  },
  sortingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  allLabel: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  sortButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F5F5F5',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
  },
  sortButtonText: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  sortButtonIcon: {
    fontSize: 10,
    color: '#666',
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#333',
    paddingVertical: 12,
    borderRadius: 25,
    gap: 8,
  },
  mapButtonIcon: {
    fontSize: 16,
  },
  mapButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  flatListContent: {
    paddingBottom: 16,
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
    backgroundColor: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
  },
  blipLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 4,
  },
  blipLocationIcon: {
    fontSize: 10,
  },
  blipLocationText: {
    fontSize: 12,
    color: '#666',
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
  blipStats: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 12,
  },
  blipStat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  blipStatIcon: {
    fontSize: 14,
  },
  blipStatText: {
    fontSize: 12,
    color: '#666',
    fontWeight: '600',
  },
  blipTitle: {
    fontSize: 13,
    color: '#333',
    paddingHorizontal: 12,
    paddingBottom: 12,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 16,
  },
  loadingText: {
    color: '#333',
    fontSize: 16,
    fontWeight: '500',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 40,
    gap: 16,
  },
  errorIcon: {
    fontSize: 64,
  },
  errorText: {
    color: '#666',
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 24,
  },
  retryButton: {
    backgroundColor: '#FF6B9D',
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: 25,
    marginTop: 8,
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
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
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reportModalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    width: '85%',
    maxHeight: '70%',
    padding: 20,
  },
  reportModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  reportModalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  reportModalClose: {
    width: 30,
    height: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  reportModalCloseText: {
    fontSize: 24,
    color: '#666',
  },
  reportModalBody: {
    maxHeight: 400,
  },
  reportLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 12,
  },
  reportReasonButton: {
    backgroundColor: '#F5F5F5',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: 8,
    marginBottom: 10,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  reportReasonButtonSelected: {
    backgroundColor: '#FFE8F0',
    borderColor: '#FF6B9D',
  },
  reportReasonText: {
    fontSize: 15,
    color: '#333',
    fontWeight: '500',
  },
  reportReasonTextSelected: {
    color: '#FF6B9D',
    fontWeight: '600',
  },
  reportDetailsInput: {
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: '#333',
    minHeight: 100,
    marginBottom: 20,
  },
  reportSubmitButton: {
    backgroundColor: '#FF6B9D',
    paddingVertical: 14,
    borderRadius: 25,
    alignItems: 'center',
    marginTop: 10,
  },
  reportSubmitButtonDisabled: {
    backgroundColor: '#CCC',
  },
  reportSubmitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
