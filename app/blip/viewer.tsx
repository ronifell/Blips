import React, { useEffect, useState, useRef } from 'react';
import { View, StyleSheet, TouchableOpacity, Text, Image, Alert, ActionSheetIOS, Platform, Modal, TextInput, ScrollView, ActivityIndicator, KeyboardAvoidingView, Linking } from 'react-native';
import { Video, ResizeMode } from 'expo-av';
import { BlurView } from 'expo-blur';
import { useLocalSearchParams, useRouter, useFocusEffect } from 'expo-router';
import { incrementBlipViews, toggleLike, getBlipLikes, deleteBlip, updateBlip, toggleSaveBlip, isBlipSaved, getBlipViews, trackBlipView } from '../../lib/services/blips';
import { recordDropView } from '../../lib/services/admin-drops';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../lib/contexts/AuthContext';
import * as Location from 'expo-location';
import * as Haptics from 'expo-haptics';
import * as MediaLibrary from 'expo-media-library';
import * as FileSystem from 'expo-file-system/legacy';
import { Picker } from '@react-native-picker/picker';
import { Ionicons } from '@expo/vector-icons';
import { logger } from '@/lib/utils/logger';
import { generateSignedUrl, extractFilePath } from '../../lib/services/storage';
import CommentsBottomSheet from '../../components/CommentsBottomSheet';
import ViewersListBottomSheet from '../../components/ViewersListBottomSheet';
import { getBlipCommentCount } from '../../lib/services/comments';
import { formatBlipTime } from '@/lib/utils/time';
import { getUserCategories } from '../../services/categoryService';
import { Category } from '../../types/category';
import { getTotalReplyCount, canUserReplyToBlip } from '../../lib/services/video-replies';

export default function BlipViewer() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const videoRef = useRef<Video>(null);
  const { user, isAdmin } = useAuth();

  const blipId = params.blipId as string;
  const videoUrl = params.videoUrl as string;
  const distance = params.distance as string;
  const userId = params.userId as string;
  const username = params.username as string;
  const blipLatitude = parseFloat(params.blipLatitude as string);
  const blipLongitude = parseFloat(params.blipLongitude as string);
  const isRemoteAccess = params.isRemoteAccess === 'true';
  const initialCommentId = params.initialCommentId as string;
  const createdAt = params.createdAt as string;
  const openComments = params.openComments === 'true';
  const dropRadius = params.dropRadius ? parseFloat(params.dropRadius as string) : null; // Custom radius for admin drops (in feet)

  const [likeCount, setLikeCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [viewCount, setViewCount] = useState(0);
  const [userAvatar, setUserAvatar] = useState<string | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  const [canView, setCanView] = useState(true);
  const [distanceInFeet, setDistanceInFeet] = useState<number>(0);
  const [hasViewedBlip, setHasViewedBlip] = useState(false);
  const [hasShownTooFarAlert, setHasShownTooFarAlert] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [reportReason, setReportReason] = useState('Bullying or Harassment');
  const [reportDetails, setReportDetails] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [signedVideoUrl, setSignedVideoUrl] = useState<string | null>(null);
  const [showComments, setShowComments] = useState(false);
  const [showViewers, setShowViewers] = useState(false);
  const [commentCount, setCommentCount] = useState(0);
  const [blipVisibility, setBlipVisibility] = useState<string | null>(null);
  const [showCategoryModal, setShowCategoryModal] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [currentCategoryId, setCurrentCategoryId] = useState<string | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [blipOwnerId, setBlipOwnerId] = useState<string | null>(null);
  const [videoReplyCount, setVideoReplyCount] = useState(0);
  const [canReply, setCanReply] = useState(false);
  const [remainingReplies, setRemainingReplies] = useState(0);
  const [allowVideoReplies, setAllowVideoReplies] = useState(true);
  const [isPersonalizedBlip, setIsPersonalizedBlip] = useState(false);
  const [personalizedRecipientUsername, setPersonalizedRecipientUsername] = useState<string | null>(null);

  // Check if this is an admin drop (watch-only mode)
  const isAdminDrop = userId === 'admin' || username === 'Blips Admin' || username === 'Blips';

  // Check if this is a personalized blip for the current user
  useEffect(() => {
    const checkPersonalizedBlip = async () => {
      if (!user || !blipId) return;

      try {
        // Check if current user is a recipient of this blip
        const { data: recipientData } = await supabase
          .from('blip_recipients')
          .select('blip_id')
          .eq('blip_id', blipId)
          .eq('recipient_id', user.id)
          .single();

        if (recipientData) {
          // This is a personalized blip for the current user
          setIsPersonalizedBlip(true);
          // The creator's username is already available in the `username` param
          setPersonalizedRecipientUsername(username);
        }
      } catch (error) {
        // Not a personalized blip or query failed
        logger.log('Not a personalized blip for current user');
      }
    };

    checkPersonalizedBlip();
  }, [blipId, user, username]);

  // Open native maps app with directions to blip location
  const openDirections = async () => {
    const destination = `${blipLatitude},${blipLongitude}`;

    // Create URL for different map providers
    const appleMapsUrl = `maps://app?daddr=${destination}`;
    const googleMapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${destination}`;

    try {
      // On iOS, try Apple Maps first
      if (Platform.OS === 'ios') {
        const canOpenAppleMaps = await Linking.canOpenURL(appleMapsUrl);
        if (canOpenAppleMaps) {
          await Linking.openURL(appleMapsUrl);
        } else {
          // Fallback to Google Maps in browser
          await Linking.openURL(googleMapsUrl);
        }
      } else {
        // On Android, open Google Maps (will prompt to choose app if multiple map apps installed)
        await Linking.openURL(googleMapsUrl);
      }
    } catch (error) {
      logger.error('Error opening maps:', error);
      Alert.alert('Error', 'Could not open maps application');
    }
  };

  useEffect(() => {
    let locationSubscription: Location.LocationSubscription | null = null;
    let isMounted = true;

    const checkDistanceAndLoad = async () => {
      try {
        setIsLoading(true);
        setLoadError(null);

        // For admin drops, skip fetching owner from database (watch-only mode)
        let ownerId = userId;
        if (!isAdminDrop && (!ownerId || ownerId === '' || ownerId === 'undefined')) {
          const { data: blipData } = await supabase
            .from('blips')
            .select('user_id')
            .eq('id', blipId)
            .single();

          if (blipData) {
            ownerId = blipData.user_id;
          }
        }

        if (isMounted) {
          setBlipOwnerId(ownerId);
        }

        // Check if this is the user's own blip (admin drops are never own blips)
        const isOwnBlip = !isAdminDrop && user?.id === ownerId;

        // Skip location check entirely for own blips, admins, or remote access
        if (isOwnBlip || isAdmin || isRemoteAccess) {
          // For admin drops, skip all database operations (watch-only mode)
          if (!isAdminDrop) {
            // Load user avatar and blip visibility
            if (userId) {
              loadUserAvatar();
            }

            // Load blip visibility
            if (blipId) {
              loadBlipVisibility();
            }

            // Always load video reply data for regular blips (admins can send video replies)
            await loadVideoReplyData();
          }

          // Generate signed URL for secure video access
          try {
            const filePath = extractFilePath(videoUrl);
            const signed = await generateSignedUrl(filePath, 3600); // 1 hour expiry
            if (isMounted) {
              setSignedVideoUrl(signed);
            }
            logger.log('✅ Signed URL generated successfully');
          } catch (error) {
            logger.error('❌ Error generating signed URL:', error);
            // Fallback to original URL for backward compatibility
            if (isMounted) {
              setSignedVideoUrl(videoUrl);
            }
          }

          // Track views differently for admin drops vs regular blips
          if (blipId && !hasViewedBlip) {
            logger.log('👀 [viewer.tsx] About to track view - blipId:', blipId, 'isAdminDrop:', isAdminDrop);
            if (isAdminDrop) {
              // For admin drops, track view in admin_drop_views table and increment counter
              if (user) {
                logger.log('👤 [viewer.tsx] User is logged in, calling recordDropView for userId:', user.id);
                try {
                  const success = await recordDropView(blipId, user.id);
                  logger.log('📊 [viewer.tsx] recordDropView returned:', success);
                  if (success) {
                    logger.log('✅ [viewer.tsx] Admin drop view tracked and counter incremented');
                  } else {
                    logger.log('ℹ️ [viewer.tsx] User has already viewed this admin drop (or update failed)');
                  }
                } catch (error) {
                  logger.error('❌ [viewer.tsx] Error tracking admin drop view:', error);
                }
              } else {
                logger.log('⚠️ [viewer.tsx] User is not logged in, cannot track admin drop view');
              }
            } else {
              // For regular blips, use existing view tracking (skip for admins - incognito mode)
              if (!isAdmin) {
                incrementBlipViews(blipId);
                trackBlipView(blipId); // Track who viewed this blip
              }
              await loadLikeData();
              await loadCommentCount();
              await loadViewCount();
              await loadSaveStatus();
            }
            setHasViewedBlip(true);
          }

          // Load categories for own blips
          if (isOwnBlip) {
            await loadCategories();
          }

          // Data loaded successfully
          setIsLoading(false);

          // Auto-open comments if navigating from comment notification
          if (openComments) {
            setShowComments(true);
          }

          return; // Exit early, no location tracking needed
        }

        // For other users' blips: Get initial location
        const currentLocation = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced, // Changed from High to Balanced for better battery life
        });

        if (!isMounted) return; // Guard against updates after unmount

        // Calculate initial distance using Haversine formula
        const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
          const R = 6371e3; // Earth's radius in meters
          const φ1 = (lat1 * Math.PI) / 180;
          const φ2 = (lat2 * Math.PI) / 180;
          const Δφ = ((lat2 - lat1) * Math.PI) / 180;
          const Δλ = ((lon2 - lon1) * Math.PI) / 180;

          const a =
            Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
          const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          return R * c; // Distance in meters
        };

        const distanceMeters = calculateDistance(
          currentLocation.coords.latitude,
          currentLocation.coords.longitude,
          blipLatitude,
          blipLongitude
        );

        const feet = Math.round(distanceMeters * 3.28084);
        setDistanceInFeet(feet);

        // For admin drops, skip database operations (watch-only mode)
        if (!isAdminDrop) {
          // Load user avatar and blip visibility (before distance check so it shows on "too far" screen)
          if (userId) {
            loadUserAvatar();
          }

          // Load blip visibility
          if (blipId) {
            loadBlipVisibility();
          }
        }

        // Generate signed URL for secure video access
        try {
          const filePath = extractFilePath(videoUrl);
          const signed = await generateSignedUrl(filePath, 3600); // 1 hour expiry
          if (isMounted) {
            setSignedVideoUrl(signed);
          }
          logger.log('✅ Signed URL generated successfully');
        } catch (error) {
          logger.error('❌ Error generating signed URL:', error);
          // Fallback to original URL for backward compatibility
          if (isMounted) {
            setSignedVideoUrl(videoUrl);
          }
        }

        // Format distance for alert
        const formattedDistance = feet >= 500
          ? `${(feet / 5280).toFixed(1)} miles`
          : `${feet}ft`;

        // Determine the required radius - use custom radius for admin drops, otherwise default to 100ft for initial access
        const requiredRadius = isAdminDrop && dropRadius ? dropRadius : 100;

        // Only check distance if it's NOT the user's own blip AND user is NOT an admin AND NOT remote access
        if (!isOwnBlip && !isAdmin && !isRemoteAccess && feet > requiredRadius) {
          setCanView(false);
          Alert.alert(
            'Too Far Away',
            `You must be within ${requiredRadius}ft of this ${isAdminDrop ? 'drop' : 'blip'} to watch it. You are currently ${formattedDistance} away.`,
            [
              {
                text: 'Get Directions',
                onPress: async () => {
                  await openDirections();
                  router.back();
                }
              },
              {
                text: 'Go Back',
                onPress: () => router.back()
              }
            ]
          );
          return;
        }

        // Track views differently for admin drops vs regular blips
        if (blipId && !hasViewedBlip) {
          if (isAdminDrop) {
            // For admin drops, track view in admin_drop_views table
            if (user) {
              try {
                await supabase
                  .from('admin_drop_views')
                  .insert({
                    admin_drop_id: blipId,
                    viewer_id: user.id,
                  });
                logger.log('✅ Admin drop view tracked');
              } catch (error) {
                logger.error('❌ Error tracking admin drop view:', error);
              }
            }
          } else {
            // For regular blips, use existing view tracking (skip for admins - incognito mode)
            if (!isAdmin) {
              incrementBlipViews(blipId);
              trackBlipView(blipId); // Track who viewed this blip
            }
            await loadLikeData();
            await loadCommentCount();
            await loadViewCount();
            await loadSaveStatus();
            await loadVideoReplyData();
          }
          setHasViewedBlip(true);
        }

        // Load categories for own blips
        if (isOwnBlip) {
          await loadCategories();
        }

        // Data loaded successfully
        setIsLoading(false);

        // Auto-open comments if navigating from comment notification
        if (openComments) {
          setShowComments(true);
        }

        // Start watching location for continuous updates (only if not own blip AND not admin AND not remote access)
        if (!isOwnBlip && !isAdmin && !isRemoteAccess) {
          locationSubscription = await Location.watchPositionAsync(
            {
              accuracy: Location.Accuracy.Low, // Low accuracy sufficient for 100ft distance check
              timeInterval: 15000, // Every 15 seconds for 100ft check (was 5s - improved battery)
              distanceInterval: 30, // Every 30 meters (was 10m - improved battery)
            },
            (newPosition) => {
              if (!isMounted) return; // Guard against updates after unmount

              const updatedDistanceMeters = calculateDistance(
                newPosition.coords.latitude,
                newPosition.coords.longitude,
                blipLatitude,
                blipLongitude
              );

              const updatedFeet = Math.round(updatedDistanceMeters * 3.28084);
              setDistanceInFeet(updatedFeet);

              // Determine the required radius - use custom radius for admin drops, otherwise default to 0.75 miles (3960 feet)
              const requiredRadius = isAdminDrop && dropRadius ? dropRadius : 3960;

              // Check if user moved too far away - only show alert once
              if (updatedFeet > requiredRadius && !hasShownTooFarAlert) {
                setCanView(false);
                setHasShownTooFarAlert(true);

                // Format distance for alert
                const formattedDistance = updatedFeet >= 500
                  ? `${(updatedFeet / 5280).toFixed(1)} miles`
                  : `${updatedFeet}ft`;

                Alert.alert(
                  'Too Far Away',
                  `You moved too far from this ${isAdminDrop ? 'drop' : 'blip'}. You are currently ${formattedDistance} away.`,
                  [
                    {
                      text: 'Get Directions',
                      onPress: async () => {
                        await openDirections();
                        router.back();
                      }
                    },
                    {
                      text: 'Go Back',
                      onPress: () => router.back()
                    }
                  ]
                );
              }
            }
          );
        }
      } catch (error) {
        logger.error('Error checking distance:', error);
        setLoadError('Failed to load blip data. Please try again.');
        setIsLoading(false);
      }
    };

    checkDistanceAndLoad();

    // Cleanup: unload video and stop location tracking
    return () => {
      isMounted = false; // Prevent any pending state updates

      if (videoRef.current) {
        videoRef.current.unloadAsync().catch(() => {
          // Ignore errors if video isn't ready
        });
      }

      if (locationSubscription) {
        locationSubscription.remove();
      }
    };
  }, [blipId, userId, blipLatitude, blipLongitude]);

  // Pause video when screen loses focus (e.g., navigating to profile)
  useFocusEffect(
    React.useCallback(() => {
      return () => {
        // Pause when screen loses focus
        if (videoRef.current) {
          videoRef.current.pauseAsync().catch(() => {
            // Ignore errors if video isn't ready
          });
        }
      };
    }, [])
  );

  const loadLikeData = async () => {
    const { count, isLiked: liked } = await getBlipLikes(blipId);
    setLikeCount(count);
    setIsLiked(liked);
  };

  const loadCommentCount = async () => {
    const count = await getBlipCommentCount(blipId);
    setCommentCount(count);
  };

  const loadViewCount = async () => {
    const count = await getBlipViews(blipId);
    setViewCount(count);
  };

  const loadUserAvatar = async () => {
    const { data } = await supabase
      .from('users')
      .select('avatar_url, is_verified')
      .eq('id', userId)
      .single();

    if (data) {
      if (data.avatar_url) {
        setUserAvatar(data.avatar_url);
      }
      setIsVerified(data.is_verified || false);
    }
  };

  const loadBlipVisibility = async () => {
    const { data } = await supabase
      .from('blips')
      .select('visibility, allow_video_replies')
      .eq('id', blipId)
      .single();

    if (data) {
      if (data.visibility) {
        setBlipVisibility(data.visibility);
      }
      if (data.allow_video_replies !== undefined) {
        setAllowVideoReplies(data.allow_video_replies);
      }
    }
  };

  const loadSaveStatus = async () => {
    if (!user) return;
    try {
      const saved = await isBlipSaved(blipId);
      setIsSaved(saved);
    } catch (error) {
      logger.error('Error loading save status:', error);
    }
  };

  const loadCategories = async () => {
    if (!user) return;

    try {
      // Load user's categories
      const userCategories = await getUserCategories(user.id);
      setCategories(userCategories);

      // Load blip's current category
      const { data } = await supabase
        .from('blips')
        .select('category_id')
        .eq('id', blipId)
        .single();

      if (data) {
        setCurrentCategoryId(data.category_id);
      }
    } catch (error) {
      logger.error('Error loading categories:', error);
    }
  };

  const loadVideoReplyData = async () => {
    if (!user || isAdminDrop) return;

    try {
      // Load video reply count
      const count = await getTotalReplyCount(blipId);
      setVideoReplyCount(count);

      // Check if user can reply (only for non-owners)
      if (user.id !== userId) {
        const replyStatus = await canUserReplyToBlip(blipId, user.id);
        setCanReply(replyStatus.canReply);
        setRemainingReplies(replyStatus.remainingReplies);
      }
    } catch (error) {
      logger.error('Error loading video reply data:', error);
    }
  };

  const handleUpdateCategory = async (categoryId: string | null) => {
    // Light haptic feedback for category update
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    try {
      const { error } = await supabase
        .from('blips')
        .update({ category_id: categoryId })
        .eq('id', blipId);

      if (error) throw error;

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      setCurrentCategoryId(categoryId);
      setShowCategoryModal(false);
      Alert.alert('Success', 'Category updated');
    } catch (error) {
      logger.error('Error updating category:', error);
      Alert.alert('Error', 'Failed to update category');
    }
  };

  const handleSaveBlip = async () => {
    // Light haptic feedback for save toggle
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    // Store previous state for rollback
    const previousIsSaved = isSaved;

    // Optimistic update: Update UI immediately
    setIsSaved(!isSaved);

    try {
      // Call API in background
      const newIsSaved = await toggleSaveBlip(blipId);

      // Verify the API result matches our optimistic update
      // If not, correct the state
      if (newIsSaved !== !previousIsSaved) {
        setIsSaved(newIsSaved);
      }

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }
    } catch (error) {
      logger.error('Error saving blip:', error);

      // Rollback on failure
      setIsSaved(previousIsSaved);

      // Show error alert to user
      Alert.alert(
        'Failed to Save Blip',
        'There was a problem saving this blip. Please try again.',
        [{ text: 'OK' }]
      );
    }
  };

  const handleVideoReply = async () => {
    // Light haptic feedback for button press
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    // Check if user is within 100ft to interact with blip
    if (distanceInFeet > 100) {
      Alert.alert(
        'Too Far Away',
        `You must be within 100ft of this blip to send a video reply. You are currently ${distanceInFeet >= 500 ? `${(distanceInFeet / 5280).toFixed(1)} miles` : `${distanceInFeet}ft`} away.`,
        [{ text: 'OK' }]
      );
      return;
    }

    // Check if user can reply (hasn't reached limit)
    if (!canReply) {
      Alert.alert(
        'Reply Limit Reached',
        `You can only send 2 video replies per blip within 24 hours. Try again later.`,
        [{ text: 'OK' }]
      );
      return;
    }

    // Validate required blip information
    if (!blipId || !videoUrl || isNaN(blipLatitude) || isNaN(blipLongitude)) {
      Alert.alert(
        'Missing Information',
        'Unable to send video reply. This blip is missing location information.',
        [{ text: 'OK' }]
      );
      return;
    }

    // Navigate to camera screen for video reply
    router.push({
      pathname: '/video-reply/camera',
      params: {
        blipId,
        blipVideoUrl: videoUrl,
        blipLatitude,
        blipLongitude,
      },
    });
  };

  const handleDownload = async () => {
    // Light haptic feedback for download initiation
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    try {
      // Validate video URL exists - try signed URL first, then fallback to regular URL
      let urlToDownload = signedVideoUrl || videoUrl;
      if (!urlToDownload) {
        logger.error('📥 [Download] No video URL available for download');
        Alert.alert('Error', 'Video URL is not available. Please try refreshing the video.');
        return;
      }

      logger.log('📥 [Download] Starting download');
      logger.log('📥 [Download] Using URL type:', signedVideoUrl ? 'signed' : 'direct');
      logger.log('📥 [Download] URL:', urlToDownload.substring(0, 80) + '...');

      // Request media library permissions
      const { status } = await MediaLibrary.requestPermissionsAsync();
      if (status !== 'granted') {
        logger.error('📥 [Download] Permission denied');
        Alert.alert('Permission Required', 'Please grant permission to save videos to your device');
        return;
      }

      logger.log('📥 [Download] Permission granted, starting download...');

      // Download the video to a temporary location
      const fileUri = FileSystem.documentDirectory + `blip_${blipId}_${Date.now()}.mp4`;
      logger.log('📥 [Download] Target file:', fileUri);

      const downloadResult = await FileSystem.downloadAsync(
        urlToDownload,
        fileUri
      );

      logger.log('📥 [Download] Download complete. Status:', downloadResult.status);
      logger.log('📥 [Download] Downloaded to:', downloadResult.uri);

      if (downloadResult.status !== 200) {
        logger.error('📥 [Download] Download failed with status:', downloadResult.status);
        throw new Error(`Download failed with status ${downloadResult.status}`);
      }

      logger.log('📥 [Download] Saving to media library...');

      // Save to media library
      // Note: The video will appear in the Photos library with its original recording date
      // because iOS/Android read the embedded metadata from the MP4 file.
      // This is a platform limitation - the creation date is stored in the video's metadata,
      // not the file's filesystem timestamp.
      const asset = await MediaLibrary.createAssetAsync(downloadResult.uri);

      // Try to create album, but don't fail if it already exists
      try {
        await MediaLibrary.createAlbumAsync('Blips', asset, false);
      } catch (albumError) {
        // Album might already exist, that's fine
        logger.log('Album might already exist, video still saved');
      }

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      logger.log('📥 [Download] Success! Video saved to device');
      Alert.alert('Success', 'Video saved to your device');
    } catch (error: any) {
      logger.error('📥 [Download] Error:', error);
      logger.error('📥 [Download] Error message:', error?.message);
      logger.error('📥 [Download] Error stack:', error?.stack);

      // Show detailed error to user
      const errorMessage = error?.message || 'Unknown error occurred';
      Alert.alert(
        'Download Failed',
        `Could not download video: ${errorMessage}\n\nPlease check your internet connection and try again.`
      );
    }
  };

  const handleLike = async () => {
    // Medium haptic feedback for like toggle
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    // Store previous state for rollback
    const previousIsLiked = isLiked;
    const previousLikeCount = likeCount;

    // Optimistic update: Update UI immediately
    const optimisticIsLiked = !isLiked;
    setIsLiked(optimisticIsLiked);
    setLikeCount(prev => optimisticIsLiked ? prev + 1 : prev - 1);

    try {
      // Call API in background
      const newIsLiked = await toggleLike(blipId);

      // Verify the API result matches our optimistic update
      // If not, correct the state
      if (newIsLiked !== optimisticIsLiked) {
        setIsLiked(newIsLiked);
        setLikeCount(prev => newIsLiked ? prev + 1 : prev - 1);
      }
    } catch (error) {
      logger.error('Error toggling like:', error);

      // Rollback on failure
      setIsLiked(previousIsLiked);
      setLikeCount(previousLikeCount);

      // Show error alert to user
      Alert.alert(
        'Failed to Update Like',
        'There was a problem updating your like. Please try again.',
        [{ text: 'OK' }]
      );
    }
  };

  const handleToggleVideoReplies = async () => {
    // Light haptic feedback for video reply toggle
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    const newValue = !allowVideoReplies;

    try {
      const { error } = await supabase
        .from('blips')
        .update({ allow_video_replies: newValue })
        .eq('id', blipId);

      if (error) throw error;

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      setAllowVideoReplies(newValue);
      Alert.alert(
        'Success',
        newValue ? 'Video replies are now enabled' : 'Video replies are now disabled'
      );
    } catch (error) {
      logger.error('Error toggling video replies:', error);
      Alert.alert('Error', 'Failed to update video reply settings');
    }
  };

  const handleBlipMenu = () => {
    const videoReplyToggleText = allowVideoReplies ? 'Turn Off Video Replies' : 'Turn On Video Replies';

    const options = [
      'Cancel',
      'Edit Category',
      videoReplyToggleText,
      'Make Public',
      'Make Friends Only',
      'Make Private',
      'Delete Blip',
    ];

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options,
          destructiveButtonIndex: 6,
          cancelButtonIndex: 0,
        },
        async (buttonIndex) => {
          switch (buttonIndex) {
            case 1:
              setShowCategoryModal(true);
              break;
            case 2:
              await handleToggleVideoReplies();
              break;
            case 3:
              await handleUpdatePrivacy('public');
              break;
            case 4:
              await handleUpdatePrivacy('friends_only');
              break;
            case 5:
              await handleUpdatePrivacy('private');
              break;
            case 6:
              handleDeleteBlip();
              break;
          }
        }
      );
    } else {
      Alert.alert(
        'Manage Blip',
        'Choose an option',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Edit Category', onPress: () => setShowCategoryModal(true) },
          { text: videoReplyToggleText, onPress: handleToggleVideoReplies },
          { text: 'Make Public', onPress: () => handleUpdatePrivacy('public') },
          { text: 'Make Friends Only', onPress: () => handleUpdatePrivacy('friends_only') },
          { text: 'Make Private', onPress: () => handleUpdatePrivacy('private') },
          { text: 'Delete Blip', style: 'destructive', onPress: handleDeleteBlip },
        ]
      );
    }
  };

  const handleUpdatePrivacy = async (visibility: 'public' | 'friends_only' | 'private') => {
    // Light haptic feedback for privacy update
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    try {
      // Convert visibility to is_public and friends_only flags
      const updateData = visibility === 'public'
        ? { is_public: true, friends_only: false }
        : visibility === 'friends_only'
        ? { is_public: false, friends_only: true }
        : { is_public: false, friends_only: false };

      await updateBlip(blipId, updateData);

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      Alert.alert('Success', 'Blip privacy updated');
    } catch (error) {
      Alert.alert('Error', 'Failed to update blip privacy');
    }
  };

  const handleDeleteBlip = () => {
    Alert.alert(
      'Delete Blip',
      'Are you sure you want to delete this blip? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            // Warning haptic feedback for destructive delete action
            try {
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            } catch (error) {
              // Haptics may not be available on all devices
            }

            try {
              await deleteBlip(blipId);

              // Success haptic feedback after deletion
              try {
                await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } catch (error) {
                // Haptics may not be available on all devices
              }

              Alert.alert('Success', 'Blip deleted', [
                { text: 'OK', onPress: () => router.back() }
              ]);
            } catch (error) {
              Alert.alert('Error', 'Failed to delete blip');
            }
          },
        },
      ]
    );
  };

  const handleAdminDeleteBlip = () => {
    Alert.alert(
      'Admin: Delete Blip',
      'Are you sure you want to delete this blip as an admin? This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            // Warning haptic feedback for admin destructive action
            try {
              await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            } catch (error) {
              // Haptics may not be available on all devices
            }

            try {
              // Direct database delete for admins (bypasses ownership check)
              const { error } = await supabase
                .from('blips')
                .delete()
                .eq('id', blipId);

              if (error) throw error;

              // Success haptic feedback after deletion
              try {
                await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
              } catch (error) {
                // Haptics may not be available on all devices
              }

              Alert.alert('Success', 'Blip deleted by admin', [
                { text: 'OK', onPress: () => router.back() }
              ]);
            } catch (error) {
              logger.error('Error deleting blip as admin:', error);
              Alert.alert('Error', 'Failed to delete blip');
            }
          },
        },
      ]
    );
  };

  const handleSubmitReport = async () => {
    if (!user) {
      Alert.alert('Error', 'You must be logged in to report a blip');
      return;
    }

    try {
      const { error } = await supabase
        .from('blip_reports')
        .insert({
          blip_id: blipId,
          reported_by: user.id,
          reason: reportReason,
          details: reportDetails,
          blip_owner_id: userId,
        });

      if (error) throw error;

      setShowReportModal(false);
      setReportDetails('');
      setReportReason('Bullying or Harassment');
      Alert.alert('Success', 'Report submitted. We will review it shortly.');
    } catch (error) {
      logger.error('Error submitting report:', error);
      Alert.alert('Error', 'Failed to submit report. Please try again.');
    }
  };

  // Show loading state
  if (isLoading) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <ActivityIndicator size="large" color="#FF6B9D" />
        <Text style={styles.loadingText}>Loading blip...</Text>
      </View>
    );
  }

  // Show error state
  if (loadError) {
    return (
      <View style={[styles.container, styles.centerContent]}>
        <Text style={styles.errorIcon}>⚠️</Text>
        <Text style={styles.errorText}>{loadError}</Text>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => {
            setIsLoading(true);
            setLoadError(null);
            // Reload by navigating back and forth
            router.back();
          }}
        >
          <Text style={styles.retryButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {canView && signedVideoUrl && (
        <>
          <Video
            ref={videoRef}
            source={{ uri: signedVideoUrl }}
            style={styles.video}
            useNativeControls
            resizeMode={ResizeMode.CONTAIN}
            shouldPlay
            isLooping
            isMuted={isRemoteAccess}
          />
          {isRemoteAccess && (
            <BlurView intensity={80} style={styles.blurOverlay} tint="dark">
              <View style={styles.remoteAccessBadge}>
                <Text style={styles.remoteAccessIcon}>🔒</Text>
                <Text style={styles.remoteAccessText}>Remote Access</Text>
                <Text style={styles.remoteAccessSubtext}>Owner granted you access to interact</Text>
              </View>
            </BlurView>
          )}

          {/* Personalized Blip Banner - shown at the top */}
          {isPersonalizedBlip && personalizedRecipientUsername && (
            <View style={styles.personalizedBlipBanner}>
              <Ionicons name="heart" size={18} color="#FF6B9D" />
              <Text style={styles.personalizedBlipText}>
                Personal blip from @{personalizedRecipientUsername}
              </Text>
            </View>
          )}
        </>
      )}

      <View style={styles.overlay}>
        {/* Menu button for own blips */}
        {user?.id === userId && (
          <TouchableOpacity
            style={styles.menuButton}
            onPress={handleBlipMenu}
          >
            <Text style={styles.menuButtonText}>⋮</Text>
          </TouchableOpacity>
        )}

        {/* Delete button - only show if own blip */}
        {user?.id === userId && (
          <TouchableOpacity
            style={styles.deleteButton}
            onPress={handleDeleteBlip}
          >
            <Text style={styles.deleteButtonText}>🗑️</Text>
          </TouchableOpacity>
        )}

        {/* Report button - only show if not own blip */}
        {user?.id !== userId && !isAdmin && (
          <TouchableOpacity
            style={styles.reportButton}
            onPress={() => setShowReportModal(true)}
          >
            <Text style={styles.reportButtonText}>⚠️</Text>
          </TouchableOpacity>
        )}

        {/* Admin delete button - only show for admins viewing other people's blips */}
        {isAdmin && user?.id !== userId && (
          <TouchableOpacity
            style={styles.adminDeleteButton}
            onPress={handleAdminDeleteBlip}
          >
            <Text style={styles.adminDeleteButtonText}>🗑️</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.closeButton}
          onPress={() => router.back()}
        >
          <Text style={styles.closeButtonText}>✕</Text>
        </TouchableOpacity>

        {/* Friends Only badge - top center */}
        {blipVisibility === 'friends_only' && (
          <View style={styles.friendsOnlyBadge}>
            <Text style={styles.friendsOnlyIcon}>🔒</Text>
            <Text style={styles.friendsOnlyText}>Friends Only</Text>
          </View>
        )}

        {/* User info - bottom left */}
        {username && userId && (
          <TouchableOpacity
            style={styles.userInfo}
            onPress={() => router.push({
              pathname: '/profile/[userId]',
              params: { userId }
            })}
          >
            <View style={styles.userAvatar}>
              {userAvatar ? (
                <Image source={{ uri: userAvatar }} style={styles.userAvatarImage} />
              ) : (
                <Text style={styles.userAvatarText}>
                  {username.charAt(0).toUpperCase()}
                </Text>
              )}
            </View>
            <View style={styles.userInfoText}>
              <View style={styles.usernameRow}>
                <Text style={styles.username}>@{username}</Text>
                {isVerified && (
                  <Ionicons name="checkmark-circle" size={16} color="#1DA1F2" style={styles.verifiedIcon} />
                )}
              </View>
              {createdAt && (
                <Text style={styles.timestamp}>{formatBlipTime(createdAt)}</Text>
              )}
            </View>
          </TouchableOpacity>
        )}

        {/* Right side actions - hidden for admin drops */}
        {!isAdminDrop && (
          <View style={styles.rightActions}>
            {/* Like button */}
            <TouchableOpacity style={styles.actionButton} onPress={handleLike}>
              <View style={styles.actionIconContainer}>
                <Text style={styles.actionIcon}>{isLiked ? '❤️' : '🤍'}</Text>
              </View>
              <Text style={styles.actionCount}>{likeCount}</Text>
            </TouchableOpacity>

            {/* Comment button */}
            <TouchableOpacity
              style={styles.actionButton}
              onPress={() => setShowComments(true)}
            >
              <View style={styles.actionIconContainer}>
                <Text style={styles.actionIcon}>💬</Text>
              </View>
              <Text style={styles.actionCount}>{commentCount}</Text>
            </TouchableOpacity>

            {/* Video Reply button - only for non-owners within 100ft */}
            {user?.id !== userId && distanceInFeet <= 100 && canReply && allowVideoReplies && (
              <TouchableOpacity style={styles.actionButton} onPress={handleVideoReply}>
                <View style={styles.actionIconContainer}>
                  <Text style={styles.actionIcon}>🎥</Text>
                </View>
                <Text style={styles.actionCount}>{videoReplyCount > 0 ? videoReplyCount : 'Reply'}</Text>
              </TouchableOpacity>
            )}

            {/* View count - tappable for owner to see viewer list */}
            {user?.id === userId ? (
              <TouchableOpacity style={styles.actionButton} onPress={() => setShowViewers(true)}>
                <View style={styles.actionIconContainer}>
                  <Text style={styles.actionIcon}>👀</Text>
                </View>
                <Text style={styles.actionCount}>{viewCount}</Text>
              </TouchableOpacity>
            ) : (
              <View style={styles.actionButton}>
                <View style={styles.actionIconContainer}>
                  <Text style={styles.actionIcon}>👀</Text>
                </View>
                <Text style={styles.actionCount}>{viewCount}</Text>
              </View>
            )}

            {/* Download button - only for own blips */}
            {user?.id === userId && (
              <TouchableOpacity style={styles.actionButton} onPress={handleDownload}>
                <View style={styles.actionIconContainer}>
                  <Text style={styles.actionIcon}>⬇️</Text>
                </View>
                <Text style={styles.actionCount}>Save</Text>
              </TouchableOpacity>
            )}

            {/* Save Blip button */}
            <TouchableOpacity style={styles.actionButton} onPress={handleSaveBlip}>
              <View style={styles.actionIconContainer}>
                <Text style={styles.actionIcon}>{isSaved ? '🔖' : '📑'}</Text>
              </View>
              <Text style={styles.actionCount}>{isSaved ? 'Saved' : 'Save'}</Text>
            </TouchableOpacity>
          </View>
        )}

        {distanceInFeet > 0 && (
          <View style={styles.distanceIndicator}>
            <Text style={styles.distanceText}>
              {distanceInFeet >= 500
                ? `${(distanceInFeet / 5280).toFixed(1)}mi away`
                : `${distanceInFeet}ft away`}
            </Text>
          </View>
        )}
      </View>

      {/* Report Modal */}
      <Modal
        visible={showReportModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowReportModal(false)}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={{ flex: 1 }}
        >
          <TouchableOpacity
            activeOpacity={1}
            style={styles.modalOverlay}
            onPress={() => setShowReportModal(false)}
          >
            <TouchableOpacity activeOpacity={1} onPress={(e) => e.stopPropagation()}>
              <ScrollView
                contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }}
                keyboardShouldPersistTaps="handled"
              >
                <View style={styles.modalContent}>
                  <Text style={styles.modalTitle}>Why are you reporting this blip?</Text>

                  {/* Reason Picker */}
                  <Text style={styles.detailsLabel}>Reason:</Text>
                  <View style={styles.pickerContainer}>
                    <Picker
                      selectedValue={reportReason}
                      onValueChange={(value) => setReportReason(value)}
                      style={styles.picker}
                      itemStyle={styles.pickerItem}
                    >
                      <Picker.Item label="Bullying or Harassment" value="Bullying or Harassment" />
                      <Picker.Item label="Nudity or Graphic Content" value="Nudity or Graphic Content" />
                      <Picker.Item label="Privacy Concerns" value="Privacy Concerns" />
                      <Picker.Item label="Other" value="Other" />
                    </Picker>
                  </View>

                  {/* Details Text Input */}
                  <Text style={styles.detailsLabel}>Add any other details:</Text>
                  <TextInput
                    style={styles.detailsInput}
                    multiline
                    numberOfLines={4}
                    placeholder="Provide additional context..."
                    value={reportDetails}
                    onChangeText={setReportDetails}
                    placeholderTextColor="#999"
                  />

                  {/* Buttons */}
                  <View style={styles.modalButtons}>
                    <TouchableOpacity
                      style={[styles.modalButton, styles.cancelButton]}
                      onPress={() => {
                        setShowReportModal(false);
                        setReportDetails('');
                        setReportReason('Bullying or Harassment');
                      }}
                    >
                      <Text style={styles.cancelButtonText}>Cancel</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.modalButton, styles.submitButton]}
                      onPress={handleSubmitReport}
                    >
                      <Text style={styles.submitButtonText}>Submit</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </ScrollView>
            </TouchableOpacity>
          </TouchableOpacity>
        </KeyboardAvoidingView>
      </Modal>

      {/* Category Selection Modal */}
      <Modal
        visible={showCategoryModal}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setShowCategoryModal(false)}
      >
        <TouchableOpacity
          activeOpacity={1}
          style={styles.modalOverlay}
          onPress={() => setShowCategoryModal(false)}
        >
          <TouchableOpacity activeOpacity={1} onPress={(e) => e.stopPropagation()}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>Select Category</Text>

              <ScrollView style={styles.categoryList} showsVerticalScrollIndicator={false}>
                {categories.map((category) => (
                  <TouchableOpacity
                    key={category.id}
                    style={[
                      styles.categoryOption,
                      currentCategoryId === category.id && styles.categoryOptionSelected,
                    ]}
                    onPress={() => handleUpdateCategory(category.id)}
                  >
                    <View style={styles.categoryOptionContent}>
                      <View style={styles.categoryOptionLeft}>
                        {category.icon && (
                          <Text style={styles.categoryOptionIcon}>{category.icon}</Text>
                        )}
                        <Text style={styles.categoryOptionName}>{category.name}</Text>
                      </View>
                      {currentCategoryId === category.id && (
                        <Text style={styles.categoryCheckmark}>✓</Text>
                      )}
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalButton, styles.cancelButton]}
                onPress={() => setShowCategoryModal(false)}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        </TouchableOpacity>
      </Modal>

      {/* Comments Bottom Sheet */}
      <CommentsBottomSheet
        visible={showComments}
        onClose={() => {
          setShowComments(false);
          loadCommentCount(); // Reload count when closing
        }}
        blipId={blipId}
        blipOwnerId={blipOwnerId || ''}
        blipLatitude={blipLatitude}
        blipLongitude={blipLongitude}
        isRemoteAccess={isRemoteAccess}
        initialCommentId={initialCommentId}
      />

      {/* Viewers List Bottom Sheet */}
      <ViewersListBottomSheet
        visible={showViewers}
        onClose={() => setShowViewers(false)}
        blipId={blipId}
        blipOwnerId={userId}
      />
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
  errorIcon: {
    fontSize: 64,
  },
  errorText: {
    color: '#fff',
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
  video: {
    flex: 1,
  },
  blurOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
  },
  remoteAccessBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 24,
    paddingVertical: 20,
    borderRadius: 16,
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  remoteAccessIcon: {
    fontSize: 32,
    marginBottom: 4,
  },
  remoteAccessText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  remoteAccessSubtext: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 14,
    textAlign: 'center',
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    pointerEvents: 'box-none',
  },
  menuButton: {
    position: 'absolute',
    top: 60,
    left: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  menuButtonText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  closeButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#fff',
    fontSize: 24,
    fontWeight: 'bold',
  },
  deleteButton: {
    position: 'absolute',
    top: 60,
    right: 70,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(220, 38, 38, 0.9)', // Red background for delete
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteButtonText: {
    fontSize: 20,
  },
  reportButton: {
    position: 'absolute',
    top: 60,
    right: 70,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reportButtonText: {
    fontSize: 20,
  },
  adminDeleteButton: {
    position: 'absolute',
    top: 60,
    right: 70,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(220, 38, 38, 0.9)', // Red background for admin delete
    justifyContent: 'center',
    alignItems: 'center',
  },
  adminDeleteButtonText: {
    fontSize: 20,
  },
  userInfo: {
    position: 'absolute',
    left: 20,
    bottom: 120,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    pointerEvents: 'auto',
  },
  userAvatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FF69B4',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    overflow: 'hidden',
  },
  userAvatarImage: {
    width: '100%',
    height: '100%',
  },
  userAvatarText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  userInfoText: {
    gap: 2,
  },
  usernameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  username: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  verifiedIcon: {
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  timestamp: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 13,
    fontWeight: '500',
    textShadowColor: 'rgba(0, 0, 0, 0.75)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  rightActions: {
    position: 'absolute',
    right: 20,
    bottom: 120,
    gap: 20,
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
  distanceIndicator: {
    position: 'absolute',
    bottom: 40,
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  distanceText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  friendsOnlyBadge: {
    position: 'absolute',
    top: 110,
    alignSelf: 'center',
    backgroundColor: 'rgba(155, 89, 182, 0.9)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  friendsOnlyIcon: {
    fontSize: 14,
  },
  friendsOnlyText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  personalizedBlipBanner: {
    position: 'absolute',
    top: 110,
    alignSelf: 'center',
    backgroundColor: 'rgba(255, 107, 157, 0.95)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
  },
  personalizedBlipText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  // Report Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '100%',
    maxWidth: 400,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 20,
    textAlign: 'center',
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    marginBottom: 16,
    backgroundColor: '#F5F5F5',
    overflow: 'hidden',
  },
  picker: {
    height: Platform.OS === 'ios' ? 150 : 50,
    width: '100%',
  },
  pickerItem: {
    height: 150,
    fontSize: 16,
    color: '#333',
  },
  detailsLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  detailsInput: {
    borderWidth: 1,
    borderColor: '#E0E0E0',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: '#333',
    backgroundColor: '#F5F5F5',
    minHeight: 100,
    textAlignVertical: 'top',
    marginBottom: 20,
  },
  modalButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  cancelButton: {
    backgroundColor: '#F0F0F0',
  },
  cancelButtonText: {
    color: '#666',
    fontSize: 16,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#FF6B9D',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  // Category Modal
  categoryList: {
    maxHeight: 400,
    marginBottom: 16,
  },
  categoryOption: {
    backgroundColor: '#F5F5F5',
    borderRadius: 12,
    padding: 16,
    marginBottom: 8,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  categoryOptionSelected: {
    backgroundColor: '#FFF0F5',
    borderColor: '#FF6B9D',
  },
  categoryOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  categoryOptionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  categoryOptionIcon: {
    fontSize: 24,
  },
  categoryOptionName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    flex: 1,
  },
  categoryCheckmark: {
    fontSize: 20,
    color: '#FF6B9D',
    fontWeight: 'bold',
  },
});
