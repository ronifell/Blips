import React, { useEffect, useState, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Image,
  FlatList,
  Dimensions,
  Alert,
  ActionSheetIOS,
  Platform,
  Modal,
  ActivityIndicator,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { Video, ResizeMode, AVPlaybackStatus } from 'expo-av';
import { BlurView } from 'expo-blur';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import { uploadProfileImage } from '../../lib/services/storage';
import { getBlipLikes } from '../../lib/services/blips';
import { getOrCreateConversation } from '../../lib/services/messages';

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
function BlipCard({ blip }: { blip: UserBlip }) {
  const previewVideoRef = useRef<Video>(null);
  const [showPreview, setShowPreview] = useState(false);

  // Cleanup video when modal closes
  useEffect(() => {
    if (!showPreview && previewVideoRef.current) {
      // Unload video to free memory
      previewVideoRef.current.unloadAsync().catch(err =>
        console.error('Error unloading video:', err)
      );
    }
  }, [showPreview]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (previewVideoRef.current) {
        previewVideoRef.current.unloadAsync().catch(err =>
          console.error('Error unloading video on unmount:', err)
        );
      }
    };
  }, []);

  const handlePeak = async () => {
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
          console.error('Error playing video:', error);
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

          {/* Blur overlay */}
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
      <Modal
        visible={showPreview}
        transparent={false}
        animationType="fade"
        onRequestClose={() => setShowPreview(false)}
      >
        <View style={styles.previewContainer}>
          {/* Full-screen video - only mounted when modal is visible */}
          {showPreview && (
            <Video
              ref={previewVideoRef}
              source={{ uri: blip.video_url }}
              style={styles.previewVideo}
              resizeMode={ResizeMode.CONTAIN}
              shouldPlay={false}
              isLooping={false}
              isMuted={true}
            />
          )}

          {/* Blur overlay on top */}
          <BlurView intensity={50} style={styles.previewBlurOverlay} tint="dark">
            <Text style={styles.previewText}>3 Second Preview</Text>
          </BlurView>
        </View>
      </Modal>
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
  const { user: currentUser } = useAuth();
  const userId = params.userId as string;

  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [blips, setBlips] = useState<UserBlip[]>([]);
  const [followersCount, setFollowersCount] = useState(0);
  const [friendsCount, setFriendsCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [friendRequestSent, setFriendRequestSent] = useState(false);
  const [sortBy, setSortBy] = useState<'nearest' | 'furthest' | 'most_liked' | 'newest'>('newest');
  const [userLocation, setUserLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Log auth state
  useEffect(() => {
    console.log('🔐 Current user:', currentUser?.id);
    console.log('🆔 Requested userId:', userId);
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
      console.error('Error getting location:', error);
    }
  };

  const loadProfileData = async () => {
    console.log('🔐 Loading profile for userId:', userId);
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
        console.error('❌ Error loading profile:', profileError);
        setLoadError('Failed to load profile. Please try again.');
        Alert.alert('Error', 'Failed to load profile. Please try again.');
        setIsLoading(false);
        return;
      }

      if (profileData) {
        console.log('✅ Profile loaded:', profileData.username);
        setProfile(profileData);
      } else {
        console.error('❌ No profile data returned');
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
        console.error('❌ Error loading blips:', blipsError);
      }

      if (blipsData) {
        console.log('✅ Loaded blips:', blipsData.length);

        // Set blips immediately with location coordinates (no async needed)
        const blipsWithLocation = blipsData.map(blip => ({
          ...blip,
          location_name: `${blip.latitude.toFixed(4)}, ${blip.longitude.toFixed(4)}`,
          likes_count: 0,
        }));
        setBlips(blipsWithLocation);

        // Load likes count in the background (non-blocking, but faster without geocoding)
        Promise.all(
          blipsData.map(async (blip, index) => {
            try {
              // Get likes count only (much faster than reverse geocoding)
              const { count } = await getBlipLikes(blip.id);

              // Update individual blip with likes
              setBlips(prev => {
                const updated = [...prev];
                updated[index] = {
                  ...updated[index],
                  likes_count: count,
                };
                return updated;
              });
            } catch (error) {
              console.error('Error loading likes:', error);
            }
          })
        ).catch(err => console.error('Error in background loading:', err));
      }

      // Load followers count
      const { count: followersCount } = await supabase
        .from('followers')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', userId);

      setFollowersCount(followersCount || 0);

      // Load friends count (following count)
      const { count: friendsCount } = await supabase
        .from('followers')
        .select('*', { count: 'exact', head: true })
        .eq('follower_id', userId);

      setFriendsCount(friendsCount || 0);

      // Check if current user follows this profile
      if (currentUser) {
        const { data: followData } = await supabase
          .from('followers')
          .select('id')
          .eq('follower_id', currentUser.id)
          .eq('following_id', userId)
          .single();

        setIsFollowing(!!followData);

        // Check if friend request was sent
        const { data: friendRequestData } = await supabase
          .from('friend_requests')
          .select('id')
          .eq('sender_id', currentUser.id)
          .eq('receiver_id', userId)
          .eq('status', 'pending')
          .single();

        setFriendRequestSent(!!friendRequestData);
      }

      // CRITICAL FIX: Always set isLoading to false when done
      setIsLoading(false);
    } catch (error) {
      console.error('❌ Unexpected error loading profile:', error);
      setLoadError('An unexpected error occurred. Please try again.');
      setIsLoading(false);
    }
  };

  const handleAddFriend = async () => {
    if (!currentUser) return;

    if (friendRequestSent) {
      // Cancel friend request
      await supabase
        .from('friend_requests')
        .delete()
        .eq('sender_id', currentUser.id)
        .eq('receiver_id', userId)
        .eq('status', 'pending');

      setFriendRequestSent(false);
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

      setFriendRequestSent(true);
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

    const conversationId = await getOrCreateConversation(currentUser.id, profile.id);
    if (conversationId) {
      router.push({
        pathname: '/chats/[conversationId]',
        params: {
          conversationId,
          otherUserId: profile.id,
          otherUsername: profile.username,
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

  const handleMenuPress = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ['Cancel', 'Log Out'],
          destructiveButtonIndex: 1,
          cancelButtonIndex: 0,
        },
        async (buttonIndex) => {
          if (buttonIndex === 1) {
            // Log out
            await handleLogout();
          }
        }
      );
    } else {
      Alert.alert(
        'Menu',
        'Choose an option',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Log Out',
            style: 'destructive',
            onPress: handleLogout,
          },
        ]
      );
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
      console.error('Error uploading avatar:', error);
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
      pathname: '/(tabs)',
      params: { filterUserId: userId, filterUsername: profile?.username || '' },
    });
  };

  // Render function for FlatList items (2 columns)
  const renderBlipItem = ({ item, index }: { item: UserBlip; index: number }) => {
    // For 2-column layout, add margin on alternating items
    const isLeftColumn = index % 2 === 0;
    return (
      <View style={[styles.blipCardWrapper, isLeftColumn && { marginRight: 8 }]}>
        <BlipCard blip={item} />
      </View>
    );
  };

  // Header component for FlatList
  const ListHeaderComponent = () => (
    <>
      {/* Profile Info */}
      <View style={styles.profileSection}>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{formatCount(followersCount)}</Text>
              <Text style={styles.statLabel}>Followers</Text>
            </View>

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

            <View style={styles.statItem}>
              <Text style={styles.statNumber}>{formatCount(friendsCount)}</Text>
              <Text style={styles.statLabel}>Friends</Text>
            </View>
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
                  friendRequestSent && styles.addFriendButtonRequested
                ]}
                onPress={handleAddFriend}
              >
                <Text style={styles.addFriendIcon}>👥</Text>
                <Text style={[
                  styles.addFriendText,
                  friendRequestSent && styles.addFriendTextRequested
                ]}>
                  {friendRequestSent ? 'Requested' : 'Add Friend'}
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
        <Text style={styles.headerTitle}>@{profile.username}</Text>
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
  headerTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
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
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  statItem: {
    alignItems: 'center',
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
});
