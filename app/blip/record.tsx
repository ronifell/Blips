import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Modal, ScrollView, Switch } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Video, ResizeMode } from 'expo-av';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import * as MediaLibrary from 'expo-media-library';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useSharedValue, useAnimatedStyle, withSpring, runOnJS } from 'react-native-reanimated';
import { uploadVideo } from '../../lib/services/storage';
import { createBlip } from '../../lib/services/blips';
import { createAnnouncement } from '../../lib/services/announcements';
import { supabase } from '../../lib/supabase';
import { logger } from '../../lib/utils/logger';
import { getUserCategories } from '../../services/categoryService';
import { Category } from '../../types/category';
import RecipientSelector from '../../components/RecipientSelector';
import { sendPersonalizedBlipNotifications, sendAnnouncementNotification } from '../../lib/services/notifications';

export default function RecordScreen() {
  const router = useRouter();
  const [permission, requestPermission] = useCameraPermissions();
  const [isRecording, setIsRecording] = useState(false);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [facing, setFacing] = useState<'back' | 'front'>('back');
  const [zoom, setZoom] = useState(0);
  const [selectedPrivacy, setSelectedPrivacy] = useState<'public' | 'friends_only' | null>(null);
  const [showPostOptionsModal, setShowPostOptionsModal] = useState(false);
  const [isVerified, setIsVerified] = useState(false);
  const [maxDuration, setMaxDuration] = useState(30); // Default 30s for regular users
  const [capturedLocation, setCapturedLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [allowVideoReplies, setAllowVideoReplies] = useState(true);
  const [showRecipientSelector, setShowRecipientSelector] = useState(false);
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]);
  const [recipientUsernames, setRecipientUsernames] = useState<string[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [showAnnouncementMenu, setShowAnnouncementMenu] = useState(false);
  // New camera features
  const [flashMode, setFlashMode] = useState<'off' | 'on' | 'auto' | 'torch'>('off');
  const [showGrid, setShowGrid] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [exposure, setExposure] = useState(0);
  const [countdown, setCountdown] = useState(0); // 0 = off, 3, 5, or 10 seconds
  const [isCountingDown, setIsCountingDown] = useState(false);
  const [countdownValue, setCountdownValue] = useState(0);
  const [showFlipFeedback, setShowFlipFeedback] = useState(false);
  const cameraRef = useRef<CameraView>(null);
  const videoRef = useRef<Video>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isRecordingRef = useRef(false);
  const facingRef = useRef<'back' | 'front'>('back'); // Track camera facing for worklets
  const startY = useRef(0);
  const lastTap = useRef<number>(0);
  const countdownTimerRef = useRef<NodeJS.Timeout | null>(null);
  const recordingTouchId = useRef<number | null>(null); // Track which finger is recording

  // Shared values for reanimated
  const recordButtonScale = useSharedValue(1);

  // Request camera and microphone permissions immediately on mount
  useEffect(() => {
    (async () => {
      if (!permission?.granted) {
        await requestPermission();
      }

      // Check if user is verified to set max recording duration
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          setCurrentUserId(user.id);

          const { data } = await supabase
            .from('users')
            .select('is_verified')
            .eq('id', user.id)
            .single();

          if (data?.is_verified) {
            setIsVerified(true);
            setMaxDuration(45); // Verified users get 45 seconds
          } else {
            setIsVerified(false);
            setMaxDuration(30); // Regular users get 30 seconds
          }

          // Load user's categories
          try {
            const userCategories = await getUserCategories(user.id);
            setCategories(userCategories);
            // Auto-select the first category (General) by default
            if (userCategories.length > 0) {
              setSelectedCategory(userCategories[0].id);
            }
          } catch (categoryError) {
            logger.error('Error loading categories:', categoryError);
          }
        }
      } catch (error) {
        logger.error('Error checking verification status:', error);
        setMaxDuration(30); // Default to 30 seconds on error
      }
    })();
  }, []);

  // Keep facingRef in sync with facing state for worklet access
  useEffect(() => {
    facingRef.current = facing;
  }, [facing]);

  // Fetch recipient usernames when post modal opens with selected recipients
  useEffect(() => {
    const fetchRecipientUsernames = async () => {
      if (showPostOptionsModal && selectedRecipients.length > 0) {
        try {
          const { data, error } = await supabase
            .from('users')
            .select('username')
            .in('id', selectedRecipients);

          if (error) {
            logger.error('Error fetching recipient usernames:', error);
            return;
          }

          if (data) {
            setRecipientUsernames(data.map(user => user.username));
          }
        } catch (error) {
          logger.error('Error fetching recipient usernames:', error);
        }
      }
    };

    fetchRecipientUsernames();
  }, [showPostOptionsModal, selectedRecipients]);

  const startRecording = async () => {
    if (!cameraRef.current || isRecordingRef.current) return;

    try {
      // Verify camera permissions again (they might have been revoked)
      if (!permission?.granted) {
        Alert.alert('Permission Required', 'Camera permission is required to record videos.');
        return;
      }

      // Check available storage before recording
      const fileSystemInfo = await FileSystem.getFreeDiskStorageAsync();
      const freeSpaceMB = fileSystemInfo / (1024 * 1024);

      if (freeSpaceMB < 50) {
        Alert.alert(
          'Insufficient Storage',
          `You need at least 50MB of free space to record a video. You have ${freeSpaceMB.toFixed(1)}MB available.`
        );
        return;
      }

      // If countdown is enabled, show countdown first
      if (countdown > 0) {
        setIsCountingDown(true);
        setCountdownValue(countdown);

        // Heavy haptic feedback when countdown starts
        try {
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        } catch (error) {
          // Haptics may not be available on all devices
        }

        // Countdown timer - use simple intervals and wait for duration
        let currentCount = countdown;
        for (let i = countdown; i > 0; i--) {
          setCountdownValue(i);

          // Light haptic for each countdown tick (except the first which had heavy haptic)
          if (i < countdown) {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          }

          // Wait 1 second before next tick
          await new Promise((resolve) => setTimeout(resolve, 1000));
        }

        // Countdown finished
        setIsCountingDown(false);
        setCountdownValue(0);
      }

      // Heavy haptic feedback when starting recording
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      // CAPTURE LOCATION AS SOON AS RECORDING STARTS
      // This ensures the blip is dropped at the location where recording began,
      // not where the user is when they press "Post" (important for driving scenarios)
      logger.log('📍 Capturing location at start of recording...');
      const { status: locationStatus } = await Location.requestForegroundPermissionsAsync();

      if (locationStatus !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required to post blips.');
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({});
      setCapturedLocation({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
      });
      logger.log('📍 Location captured:', currentLocation.coords.latitude, currentLocation.coords.longitude);

      isRecordingRef.current = true;
      setIsRecording(true);
      setRecordingTime(0);

      // Start timer
      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => {
          if (prev >= maxDuration - 1) {
            stopRecording();
            return maxDuration;
          }
          return prev + 1;
        });
      }, 1000);

      // Only pass mute parameter when true to avoid potential issues with false values
      // NOTE: The mute parameter has had reliability issues in various expo-camera versions
      // If muting still doesn't work, this may be a limitation of expo-camera on certain devices
      const recordingOptions: any = {
        maxDuration: maxDuration,
      };

      if (isMuted) {
        recordingOptions.mute = true;
        logger.log('🔇 [Record] Starting muted recording (mute: true)');
      } else {
        logger.log('🎤 [Record] Starting recording with audio (no mute parameter)');
      }

      const video = await cameraRef.current.recordAsync(recordingOptions);

      if (video && video.uri) {
        setVideoUri(video.uri);
      } else {
        throw new Error('Recording completed but no video URI returned');
      }
    } catch (error) {
      logger.error('Error recording video:', error);
      logger.error('Error details:', JSON.stringify(error, null, 2));

      // Provide specific error messages
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      const errorString = JSON.stringify(error);

      if (errorMessage.includes('storage') || errorMessage.includes('space')) {
        Alert.alert('Storage Error', 'Insufficient storage space to record video.');
      } else if (errorMessage.includes('permission') || errorMessage.includes('microphone') || errorMessage.includes('audio')) {
        Alert.alert('Permission Error', 'Microphone permission is required to record videos with audio. Please enable microphone access in Settings.');
      } else if (errorMessage.includes('camera')) {
        Alert.alert('Camera Error', 'Failed to access camera. Please check permissions in Settings.');
      } else if (errorMessage.includes('codec')) {
        Alert.alert('Recording Error', 'Video encoding failed. Please try again.');
      } else {
        // Show more detailed error for debugging
        Alert.alert(
          'Recording Failed',
          __DEV__
            ? `Error: ${errorMessage}\n\nFull error: ${errorString}`
            : 'An error occurred while recording. Please check that camera and microphone permissions are enabled in Settings, then try again.'
        );
      }

      // Complete state cleanup
      isRecordingRef.current = false;
      setIsRecording(false);
      setRecordingTime(0);
      setVideoUri(null);
      setIsCountingDown(false);
      setCountdownValue(0);

      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  const stopRecording = async () => {
    if (!cameraRef.current || !isRecordingRef.current) return;

    try {
      // Heavy haptic feedback when stopping recording
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      await cameraRef.current.stopRecording();
    } catch (error) {
      logger.error('Error stopping recording:', error);
    } finally {
      // Always clean up state and timer, regardless of success/failure
      isRecordingRef.current = false;
      setIsRecording(false);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  };

  // Helper function to hide flip feedback after delay
  const hideFlipFeedbackDelayed = () => {
    setTimeout(() => {
      setShowFlipFeedback(false);
    }, 500);
  };

  // Gesture handler for camera flip (double tap anywhere on screen)
  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      'worklet';
      if (isRecordingRef.current) {
        // Flip camera while recording - use ref to get current value in worklet
        const newFacing = facingRef.current === 'back' ? 'front' : 'back';
        facingRef.current = newFacing; // Update ref immediately

        runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Medium);
        runOnJS(setFacing)(newFacing);
        runOnJS(setShowFlipFeedback)(true);

        // Hide flip feedback after 500ms
        runOnJS(hideFlipFeedbackDelayed)();
      }
    });

  // Gesture handler for record button - uses Pan to track the specific touch
  const recordButtonGesture = Gesture.Pan()
    .minDistance(0) // Allow tracking from the start
    .onBegin((event) => {
      'worklet';
      // onBegin fires immediately on touch down (before any movement)
      // Refs can be modified directly in worklets (no runOnJS needed)
      recordingTouchId.current = 1;
      startY.current = event.absoluteY;
      isRecordingRef.current = true; // Set ref immediately

      // Visual feedback (shared values can be modified directly)
      recordButtonScale.value = withSpring(0.9);

      // Start recording on JS thread
      runOnJS(startRecording)();
    })
    .onUpdate((event) => {
      'worklet';
      // Check the ref directly (no runOnJS needed for reading refs)
      if (!isRecordingRef.current) return;

      // Update zoom based on vertical drag
      const deltaY = startY.current - event.absoluteY;
      const zoomLevel = Math.max(0, Math.min(1, deltaY / 500));
      runOnJS(setZoom)(zoomLevel);
    })
    .onEnd(() => {
      'worklet';
      // Only stop if we have a valid touch ID
      if (recordingTouchId.current !== null && isRecordingRef.current) {
        recordButtonScale.value = withSpring(1);
        isRecordingRef.current = false; // Set ref immediately
        runOnJS(stopRecording)();
        runOnJS(setZoom)(0);
        recordingTouchId.current = null;
      }
    })
    .onFinalize(() => {
      'worklet';
      // Cleanup in case gesture is cancelled
      if (recordingTouchId.current !== null) {
        recordButtonScale.value = withSpring(1);
        isRecordingRef.current = false;
        recordingTouchId.current = null;
      }
    });

  // Combine gestures to allow simultaneous double-tap and record
  const combinedGesture = Gesture.Simultaneous(doubleTapGesture, recordButtonGesture);

  // Animated style for record button
  const recordButtonAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: recordButtonScale.value }],
  }));

  // Flash/Torch toggle handler
  const toggleFlash = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    const modes: ('off' | 'on' | 'auto' | 'torch')[] = ['off', 'on', 'auto', 'torch'];
    const currentIndex = modes.indexOf(flashMode);
    setFlashMode(modes[(currentIndex + 1) % modes.length]);
  };

  // Mute audio toggle handler
  const toggleMute = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    setIsMuted(!isMuted);
  };

  // Countdown timer toggle handler
  const handleCountdownToggle = async () => {
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    const timers = [0, 3, 5, 10];
    const currentIndex = timers.indexOf(countdown);
    setCountdown(timers[(currentIndex + 1) % timers.length]);
  };

  // Exposure control handler
  const handleExposureChange = (value: number) => {
    setExposure(value);
  };

  useEffect(() => {
    return () => {
      // Stop recording if active
      if (isRecordingRef.current) {
        stopRecording();
      }

      // Clear timer
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }

      // Unload video when component unmounts for proper memory cleanup
      if (videoRef.current) {
        videoRef.current.unloadAsync().catch(() => {});
      }
    };
  }, []);

  if (!permission) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Requesting camera permission...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.container}>
        <Text style={styles.text}>Camera permission is required</Text>
        <TouchableOpacity style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Grant Permission</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const handleRetake = () => {
    setVideoUri(null);
    setRecordingTime(0);
    setSelectedPrivacy(null);
  };

  const handlePrivacySelection = async (privacy: 'public' | 'friends_only') => {
    // Light haptic feedback for privacy selection
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    // Pause video before opening modal
    if (videoRef.current) {
      await videoRef.current.pauseAsync();
    }

    setSelectedPrivacy(privacy);
    setShowPostOptionsModal(true);
  };

  const handlePersonalizedBlipSelection = async () => {
    // Light haptic feedback for personalized blip selection
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    setSelectedPrivacy('public'); // Personalized blips are public
    setShowRecipientSelector(true);
  };

  const handleAnnouncementSelection = async () => {
    // Light haptic feedback for announcement selection
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    // Pause video before opening announcement menu
    if (videoRef.current) {
      await videoRef.current.pauseAsync();
    }

    setShowAnnouncementMenu(true);
  };

  const handlePostAnnouncement = async (announcementVisibility: 'followers_only' | 'public') => {
    if (!videoUri || !capturedLocation) return;

    // Store videoUri for cleanup
    const recordedVideoUri = videoUri;

    // Close the announcement menu
    setShowAnnouncementMenu(false);

    // Pause video before uploading
    if (videoRef.current) {
      await videoRef.current.pauseAsync();
    }

    setIsUploading(true);

    try {
      logger.log('Starting announcement post process...');

      // Check if user is authenticated
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        Alert.alert('Authentication Required', 'Please sign in to post announcements.');
        setIsUploading(false);
        return;
      }

      logger.log('User authenticated:', user.id);
      logger.log('Using captured location:', capturedLocation.latitude, capturedLocation.longitude);

      logger.log('Starting video upload...');
      // Upload video to Supabase Storage with compression and thumbnail generation
      const uploadPromise = uploadVideo(videoUri, user.id);
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Upload timed out after 2 minutes')), 120000);
      });

      const { videoUrl, thumbnailUrl, filePath } = await Promise.race([uploadPromise, timeoutPromise]);
      logger.log('Video uploaded successfully');

      logger.log('Creating announcement in database...');
      // Create announcement with the selected visibility
      const result = await createAnnouncement({
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        latitude: capturedLocation.latitude,
        longitude: capturedLocation.longitude,
        visibility: announcementVisibility, // 'public' or 'followers_only'
      });

      if (!result.success || !result.data) {
        throw new Error(result.message || 'Failed to create announcement');
      }

      const announcementData = result.data;
      logger.log('Announcement created successfully:', announcementData.id);

      // CLEANUP: Delete original recorded video file
      try {
        await FileSystem.deleteAsync(recordedVideoUri, { idempotent: true });
        logger.log('Cleaned up recorded video file');
      } catch (cleanupError) {
        logger.warn('Failed to cleanup recorded video:', cleanupError);
        // Don't fail the whole operation for cleanup errors
      }

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      // Show success message
      const visibilityText = announcementVisibility === 'followers_only' ? 'your followers' : 'everyone nearby';
      Alert.alert(
        'Announcement Posted!',
        `Your announcement is now visible to ${visibilityText} on the Explorer page.`,
        [
          {
            text: 'OK',
            onPress: () => {
              // Navigate back to home
              router.dismissAll();
            },
          },
        ]
      );

      logger.log('Announcement created successfully');
    } catch (error) {
      logger.error('Error uploading announcement:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      Alert.alert('Upload Failed', `Failed to post announcement: ${errorMessage}\n\nPlease try again.`);
      setIsUploading(false);
      setShowAnnouncementMenu(false);
    }
  };

  const handleRecipientsSelected = (recipientIds: string[]) => {
    setSelectedRecipients(recipientIds);
    setShowRecipientSelector(false);
    setShowPostOptionsModal(true);
  };

  const handleScheduleForLater = async () => {
    // For personalized blips, auto-set privacy to public (recipients see it regardless of privacy setting)
    const privacy = selectedRecipients.length > 0 ? 'public' : selectedPrivacy;

    if (!videoUri || !privacy) return;

    // Pause video before navigating
    if (videoRef.current) {
      await videoRef.current.pauseAsync();
    }

    setShowPostOptionsModal(false);
    router.push({
      pathname: '/blip/schedule',
      params: {
        videoUri,
        recordingTime: recordingTime.toString(),
        visibility: privacy,
        categoryId: selectedCategory || undefined,
        recipientIds: selectedRecipients.length > 0 ? JSON.stringify(selectedRecipients) : undefined,
      },
    });
  };

  const handlePostNow = async () => {
    // For personalized blips, auto-set privacy to public (recipients see it regardless of privacy setting)
    const privacy = selectedRecipients.length > 0 ? 'public' : selectedPrivacy;

    if (!videoUri || !privacy) return;

    // Store videoUri for cleanup
    const recordedVideoUri = videoUri;

    // Pause video before uploading
    if (videoRef.current) {
      await videoRef.current.pauseAsync();
    }

    setIsUploading(true);

    try {
      logger.log('Starting post process...');

      // Check if user is authenticated
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        Alert.alert('Authentication Required', 'Please sign in to upload blips.');
        setIsUploading(false);
        setShowPostOptionsModal(false);
        return;
      }

      logger.log('User authenticated:', user.id);

      // Use the location that was captured when recording started
      // This ensures the blip is at the correct location even if user moved while recording/reviewing
      if (!capturedLocation) {
        Alert.alert('Location Error', 'Location was not captured. Please try recording again.');
        setIsUploading(false);
        setShowPostOptionsModal(false);
        return;
      }

      logger.log('📍 Using captured location:', capturedLocation.latitude, capturedLocation.longitude);

      logger.log('Starting video upload...');
      // Upload video to Supabase Storage with compression and thumbnail generation
      // Add timeout to entire upload process
      const uploadPromise = uploadVideo(videoUri, user.id);
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Upload timed out after 2 minutes')), 120000);
      });

      const { videoUrl, thumbnailUrl, filePath } = await Promise.race([uploadPromise, timeoutPromise]);
      logger.log('Video uploaded successfully');
      logger.log('File path:', filePath); // For future signed URL implementation

      logger.log('Creating blip in database...');
      // Save blip to database with visibility, category, video replies setting, and personalized recipients
      // The createBlip function now handles recipient insertion automatically
      const blipData = await createBlip({
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        latitude: capturedLocation.latitude,
        longitude: capturedLocation.longitude,
        duration: recordingTime,
        visibility: privacy,
        is_scheduled: false,
        category_id: selectedCategory || undefined,
        allow_video_replies: allowVideoReplies,
        is_personalized: selectedRecipients.length > 0,
        recipient_ids: selectedRecipients.length > 0 ? selectedRecipients : undefined,
      });

      // Send notifications to recipients if this is a personalized blip
      if (selectedRecipients.length > 0 && blipData) {
        try {
          // Get current user's data to include username in notification
          const { data: { user } } = await supabase.auth.getUser();
          if (user) {
            const { data: userData } = await supabase
              .from('users')
              .select('username')
              .eq('id', user.id)
              .single();

            if (userData?.username) {
              logger.log('Sending personalized blip notifications...');
              await sendPersonalizedBlipNotifications(
                blipData.id,
                user.id,
                userData.username,
                selectedRecipients,
                capturedLocation.latitude,
                capturedLocation.longitude
              );
            }
          }
        } catch (notifError) {
          logger.error('Error sending personalized blip notifications:', notifError);
          // Don't fail the whole operation if notifications fail
        }
      }

      // CLEANUP: Delete original recorded video file
      try {
        await FileSystem.deleteAsync(recordedVideoUri, { idempotent: true });
        logger.log('Cleaned up recorded video file');
      } catch (cleanupError) {
        logger.warn('Failed to cleanup recorded video:', cleanupError);
        // Don't fail the whole operation for cleanup errors
      }

      // Success haptic feedback for successful blip creation
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      logger.log('Blip created successfully, navigating home...');
      // Navigate back to home screen - the map will auto-refresh via useFocusEffect
      router.dismissAll();
    } catch (error) {
      logger.error('Error uploading blip:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
      Alert.alert('Upload Failed', `Failed to upload blip: ${errorMessage}\n\nPlease try again.`);
      // Don't delete video on error so user can retry
      setIsUploading(false);
      setShowPostOptionsModal(false);
    }
  };

  const toggleCameraFacing = async () => {
    // Don't flip if recording - use double tap instead
    if (isRecordingRef.current) return;

    // Light haptic feedback for camera flip
    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    setFacing(current => (current === 'back' ? 'front' : 'back'));
  };

  const handleSaveVideo = async () => {
    if (!videoUri) return;

    setIsSaving(true);

    try {
      // Request media library permissions
      const { status } = await MediaLibrary.requestPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          'Permission Required',
          'Please grant permission to save videos to your camera roll.'
        );
        setIsSaving(false);
        return;
      }

      // Save video to camera roll
      const asset = await MediaLibrary.createAssetAsync(videoUri);

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      Alert.alert('Success', 'Video saved to your camera roll!');
      logger.log('Video saved to camera roll:', asset.uri);
    } catch (error) {
      logger.error('Error saving video:', error);
      Alert.alert('Save Failed', 'Failed to save video to camera roll. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  if (videoUri) {
    return (
      <View style={styles.container}>
        <Video
          ref={videoRef}
          source={{ uri: videoUri }}
          style={styles.video}
          useNativeControls
          resizeMode={ResizeMode.CONTAIN}
          isLooping
          shouldPlay
        />

        {/* Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleRetake}
          disabled={isUploading}
        >
          <Text style={styles.backButtonText}>← Back</Text>
        </TouchableOpacity>

        {/* Save to Camera Roll Button */}
        <TouchableOpacity
          style={styles.saveButton}
          onPress={handleSaveVideo}
          disabled={isSaving || isUploading}
        >
          {isSaving ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Ionicons name="download-outline" size={24} color="#fff" />
          )}
        </TouchableOpacity>

        {/* Privacy Selection Buttons - Hidden for personalized blips */}
        {selectedRecipients.length === 0 ? (
          <View style={styles.previewControls}>
            <TouchableOpacity
              style={[styles.privacyCard, styles.announcementCard]}
              onPress={handleAnnouncementSelection}
              disabled={isUploading}
              activeOpacity={0.8}
            >
              <View style={styles.privacyCardIconContainer}>
                <Ionicons name="megaphone" size={28} color="#fff" />
              </View>
              <View style={styles.privacyCardContent}>
                <Text style={styles.privacyCardTitle}>Post Announcement</Text>
                <Text style={styles.privacyCardSubtitle}>Explorer page (24 hours)</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="#fff" style={styles.privacyCardArrow} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.privacyCard, styles.personalizedCard]}
              onPress={handlePersonalizedBlipSelection}
              disabled={isUploading}
              activeOpacity={0.8}
            >
              <View style={styles.privacyCardIconContainer}>
                <Ionicons name="paper-plane" size={28} color="#fff" />
              </View>
              <View style={styles.privacyCardContent}>
                <Text style={styles.privacyCardTitle}>Personalized Blip</Text>
                <Text style={styles.privacyCardSubtitle}>Send to specific people</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="#fff" style={styles.privacyCardArrow} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.privacyCard, styles.friendsCard]}
              onPress={() => handlePrivacySelection('friends_only')}
              disabled={isUploading}
              activeOpacity={0.8}
            >
              <View style={styles.privacyCardIconContainer}>
                <Ionicons name="people" size={28} color="#fff" />
              </View>
              <View style={styles.privacyCardContent}>
                <Text style={styles.privacyCardTitle}>Friends Only</Text>
                <Text style={styles.privacyCardSubtitle}>Share with friends</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="#fff" style={styles.privacyCardArrow} />
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.privacyCard, styles.publicCard]}
              onPress={() => handlePrivacySelection('public')}
              disabled={isUploading}
              activeOpacity={0.8}
            >
              <View style={styles.privacyCardIconContainer}>
                <Ionicons name="globe" size={28} color="#fff" />
              </View>
              <View style={styles.privacyCardContent}>
                <Text style={styles.privacyCardTitle}>Post Public</Text>
                <Text style={styles.privacyCardSubtitle}>Share with everyone</Text>
              </View>
              <Ionicons name="arrow-forward" size={20} color="#fff" style={styles.privacyCardArrow} />
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.personalizedBlipInfo}>
            <View style={styles.personalizedBlipIconContainer}>
              <Ionicons name="paper-plane" size={24} color="#FFD700" />
            </View>
            <View style={styles.personalizedBlipContent}>
              <Text style={styles.personalizedBlipTitle}>Personalized Blip</Text>
              <Text style={styles.personalizedBlipSubtitle}>
                Will be sent to {selectedRecipients.length} {selectedRecipients.length === 1 ? 'person' : 'people'}
              </Text>
            </View>
          </View>
        )}

        {/* Post Options Modal */}
        <Modal
          visible={showPostOptionsModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowPostOptionsModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              {/* Header */}
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderIconContainer}>
                  <Ionicons name="rocket" size={28} color="#FF6B9D" />
                </View>
                <Text style={styles.modalTitle}>Ready to Post?</Text>
                <Text style={styles.modalSubtitle}>Choose how you want to share your blip</Text>
              </View>

              {/* Personalized Blip Recipients Display */}
              {recipientUsernames.length > 0 && (
                <View style={styles.personalizedBlipSection}>
                  <View style={styles.personalizedBlipBanner}>
                    <Ionicons name="heart" size={20} color="#FF6B9D" />
                    <Text style={styles.personalizedBlipText}>
                      Posting a personalized blip for{' '}
                      <Text style={styles.recipientNames}>
                        {recipientUsernames.map((username, index) => {
                          if (index === recipientUsernames.length - 1) {
                            return `@${username}`;
                          } else if (index === recipientUsernames.length - 2) {
                            return `@${username} and `;
                          } else {
                            return `@${username}, `;
                          }
                        })}
                      </Text>
                    </Text>
                  </View>
                </View>
              )}

              {/* Category Selector */}
              {categories.length > 0 && (
                <View style={styles.categorySection}>
                  <View style={styles.sectionHeader}>
                    <Ionicons name="pricetag" size={18} color="#FF6B9D" />
                    <Text style={styles.categorySectionTitle}>Category</Text>
                  </View>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.categoryScroll}
                    contentContainerStyle={styles.categoryScrollContent}
                  >
                    {categories.map((category) => (
                      <TouchableOpacity
                        key={category.id}
                        style={[
                          styles.categoryOption,
                          selectedCategory === category.id && {
                            backgroundColor: category.color,
                            borderColor: category.color,
                          }
                        ]}
                        onPress={async () => {
                          try {
                            await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                          } catch (error) {
                            // Haptics may not be available on all devices
                          }
                          setSelectedCategory(category.id);
                        }}
                      >
                        {category.icon && <Text style={styles.categoryIcon}>{category.icon}</Text>}
                        <Text
                          style={[
                            styles.categoryName,
                            selectedCategory === category.id && styles.categoryNameSelected
                          ]}
                          numberOfLines={1}
                        >
                          {category.name}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              )}

              {/* Allow Video Replies Toggle */}
              <View style={styles.videoRepliesSection}>
                <View style={styles.videoRepliesRow}>
                  <View style={styles.videoRepliesIconWrapper}>
                    <Ionicons name="chatbubbles" size={24} color="#FF6B9D" />
                  </View>
                  <View style={styles.videoRepliesTextContainer}>
                    <Text style={styles.videoRepliesTitle}>Allow Video Replies</Text>
                    <Text style={styles.videoRepliesSubtext}>
                      Let others send you video replies
                    </Text>
                  </View>
                  <Switch
                    value={allowVideoReplies}
                    onValueChange={async (value) => {
                      try {
                        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      } catch (error) {
                        // Haptics may not be available on all devices
                      }
                      setAllowVideoReplies(value);
                    }}
                    trackColor={{ false: '#3C3C3E', true: '#FF6B9D' }}
                    thumbColor='#fff'
                    ios_backgroundColor='#3C3C3E'
                  />
                </View>
              </View>

              {/* Action Buttons */}
              <View style={styles.actionButtonsContainer}>
                {/* Post Now Button - Primary Action */}
                <TouchableOpacity
                  style={styles.postNowButtonModern}
                  onPress={handlePostNow}
                  disabled={isUploading}
                  activeOpacity={0.8}
                >
                  <View style={styles.postNowButtonContent}>
                    {isUploading ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <>
                        <Ionicons name="send" size={24} color="#fff" />
                        <View style={styles.postNowButtonTextContainer}>
                          <Text style={styles.postNowButtonTitle}>Post Now</Text>
                          <Text style={styles.postNowButtonSubtitle}>Share immediately</Text>
                        </View>
                      </>
                    )}
                  </View>
                </TouchableOpacity>

                {/* Schedule Button - Secondary Action */}
                <TouchableOpacity
                  style={styles.scheduleButtonModern}
                  onPress={handleScheduleForLater}
                  activeOpacity={0.8}
                >
                  <View style={styles.scheduleButtonContent}>
                    <Ionicons name="time" size={24} color="#FF6B9D" />
                    <View style={styles.scheduleButtonTextContainer}>
                      <Text style={styles.scheduleButtonTitle}>Schedule</Text>
                      <Text style={styles.scheduleButtonSubtitle}>Post later</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              </View>

              {/* Cancel Button */}
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowPostOptionsModal(false)}
                activeOpacity={0.6}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Recipient Selector Modal */}
        <RecipientSelector
          visible={showRecipientSelector}
          onClose={() => setShowRecipientSelector(false)}
          onContinue={handleRecipientsSelected}
          currentUserId={currentUserId}
          privacy={selectedPrivacy || 'public'}
        />

        {/* Announcement Visibility Menu Modal */}
        <Modal
          visible={showAnnouncementMenu}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowAnnouncementMenu(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              {/* Header */}
              <View style={styles.modalHeader}>
                <View style={styles.modalHeaderIconContainer}>
                  <Ionicons name="megaphone" size={28} color="#FF6B00" />
                </View>
                <Text style={styles.modalTitle}>Post Announcement</Text>
                <Text style={styles.modalSubtitle}>Choose who can see your announcement</Text>
              </View>

              {/* Announcement Info Banner */}
              <View style={styles.announcementInfoBanner}>
                <Ionicons name="information-circle" size={20} color="#FF6B00" />
                <Text style={styles.announcementInfoText}>
                  Announcements are visible for 24 hours and appear on the Explorer page
                </Text>
              </View>

              {/* Visibility Options */}
              <View style={styles.announcementOptionsContainer}>
                <TouchableOpacity
                  style={[styles.announcementOption, styles.followersOnlyOption]}
                  onPress={() => handlePostAnnouncement('followers_only')}
                  disabled={isUploading}
                  activeOpacity={0.8}
                >
                  <View style={styles.announcementOptionIconContainer}>
                    <Ionicons name="people" size={32} color="#fff" />
                  </View>
                  <View style={styles.announcementOptionContent}>
                    <Text style={styles.announcementOptionTitle}>Post for Followers Only</Text>
                    <Text style={styles.announcementOptionSubtitle}>
                      Only your followers can see this announcement
                    </Text>
                  </View>
                  {isUploading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Ionicons name="arrow-forward-circle" size={28} color="#fff" />
                  )}
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.announcementOption, styles.publicOption]}
                  onPress={() => handlePostAnnouncement('public')}
                  disabled={isUploading}
                  activeOpacity={0.8}
                >
                  <View style={styles.announcementOptionIconContainer}>
                    <Ionicons name="earth" size={32} color="#fff" />
                  </View>
                  <View style={styles.announcementOptionContent}>
                    <Text style={styles.announcementOptionTitle}>Post Public</Text>
                    <Text style={styles.announcementOptionSubtitle}>
                      Visible to everyone within 20-mile radius
                    </Text>
                  </View>
                  {isUploading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Ionicons name="arrow-forward-circle" size={28} color="#fff" />
                  )}
                </TouchableOpacity>
              </View>

              {/* Cancel Button */}
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowAnnouncementMenu(false)}
                disabled={isUploading}
                activeOpacity={0.6}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={styles.camera}
        ref={cameraRef}
        mode="video"
        facing={facing}
        zoom={zoom}
        flash={flashMode === 'torch' ? 'off' : flashMode}
        enableTorch={flashMode === 'torch'}
      />

      {/* Front Camera Flash Overlay - Software flash for front camera */}
      {facing === 'front' && flashMode !== 'off' && (
        <View style={styles.frontFlashOverlay} pointerEvents="none" />
      )}

      <View style={styles.touchBlocker} pointerEvents="box-none">
        {/* Double-tap area for camera flip */}
        <GestureDetector gesture={doubleTapGesture}>
          <View style={styles.doubleTapArea}>
            {isRecording && (
              <View style={styles.recordingIndicator} pointerEvents="none">
                <View style={styles.recordingDot} />
                <Text style={styles.recordingText}>
                  Recording: {recordingTime}s / {maxDuration}s{isVerified ? ' ⭐' : ''}
                </Text>
              </View>
            )}

            {zoom > 0 && (
              <View style={styles.zoomIndicator} pointerEvents="none">
                <Text style={styles.zoomText}>{(zoom * 10).toFixed(1)}x</Text>
              </View>
            )}
          </View>
        </GestureDetector>

        {/* Record button with gesture handler */}
        <GestureDetector gesture={recordButtonGesture}>
          <Animated.View style={[styles.controls, recordButtonAnimatedStyle]}>
            <View style={styles.recordButton}>
              <View style={[styles.recordButtonInner, isRecording && styles.recordingActive]} />
            </View>
          </Animated.View>
        </GestureDetector>

        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Text style={styles.backButtonText}>Back</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.flipButton}
          onPress={toggleCameraFacing}
        >
          <Text style={styles.flipButtonText}>🔄</Text>
        </TouchableOpacity>

        {/* Camera Feature Controls - Left Side */}
        <View style={styles.featureControls}>
          {/* Flash/Torch Toggle */}
          <TouchableOpacity
            style={[styles.featureButton, flashMode !== 'off' && styles.featureButtonActive]}
            onPress={toggleFlash}
          >
            <Ionicons
              name={
                flashMode === 'torch' ? 'flashlight' :
                flashMode === 'on' ? 'flash' :
                flashMode === 'auto' ? 'flash-outline' :
                'flash-off'
              }
              size={20}
              color={flashMode !== 'off' ? '#FFD700' : '#fff'}
            />
            {flashMode !== 'off' && (
              <Text style={styles.featureButtonLabel}>
                {flashMode === 'torch' ? 'ON' : flashMode.toUpperCase()}
              </Text>
            )}
          </TouchableOpacity>

          {/* Mute Toggle */}
          <TouchableOpacity
            style={[styles.featureButton, isMuted && styles.featureButtonActive]}
            onPress={toggleMute}
          >
            <Ionicons
              name={isMuted ? 'mic-off' : 'mic'}
              size={20}
              color={isMuted ? '#FF3B30' : '#fff'}
            />
          </TouchableOpacity>

          {/* Countdown Timer Toggle */}
          <TouchableOpacity
            style={[styles.featureButton, countdown > 0 && styles.featureButtonActive]}
            onPress={handleCountdownToggle}
          >
            <Ionicons
              name="timer-outline"
              size={20}
              color={countdown > 0 ? '#34C759' : '#fff'}
            />
            {countdown > 0 && (
              <Text style={styles.featureButtonLabel}>{countdown}s</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Countdown Display Overlay */}
        {isCountingDown && (
          <View style={styles.countdownOverlay}>
            <Text style={styles.countdownText}>{countdownValue}</Text>
          </View>
        )}

        {/* Camera Flip Feedback */}
        {showFlipFeedback && (
          <View style={styles.flipFeedback}>
            <Text style={styles.flipFeedbackText}>🔄</Text>
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  touchBlocker: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  doubleTapArea: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 150,
  },
  text: {
    color: '#fff',
    fontSize: 18,
    textAlign: 'center',
  },
  camera: {
    flex: 1,
  },
  frontFlashOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.9)', // Bright white overlay for front flash
  },
  video: {
    flex: 1,
  },
  recordingIndicator: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  recordingDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#ff0000',
    marginRight: 8,
  },
  recordingText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  controls: {
    position: 'absolute',
    bottom: 20,
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#000',
  },
  recordButtonInner: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#ff0000',
  },
  recordingActive: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  backButton: {
    position: 'absolute',
    top: 60,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  saveButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewControls: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
    gap: 12,
  },
  privacyCard: {
    backgroundColor: 'rgba(28, 28, 30, 0.95)',
    borderRadius: 20,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  announcementCard: {
    borderColor: '#FF6B00',
    backgroundColor: 'rgba(255, 107, 0, 0.3)',
  },
  personalizedCard: {
    borderColor: '#FFD700',
    backgroundColor: 'rgba(255, 215, 0, 0.3)',
  },
  friendsCard: {
    borderColor: '#34C759',
    backgroundColor: 'rgba(52, 199, 89, 0.3)',
  },
  publicCard: {
    borderColor: '#007AFF',
    backgroundColor: 'rgba(0, 122, 255, 0.3)',
  },
  privacyCardIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  privacyCardContent: {
    flex: 1,
  },
  privacyCardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 4,
  },
  privacyCardSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
  },
  privacyCardArrow: {
    marginLeft: 8,
    opacity: 0.6,
  },
  personalizedBlipInfo: {
    backgroundColor: 'rgba(255, 215, 0, 0.15)',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#FFD700',
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 20,
  },
  personalizedBlipIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 215, 0, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  personalizedBlipContent: {
    flex: 1,
  },
  personalizedBlipTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFD700',
    marginBottom: 4,
  },
  personalizedBlipSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 215, 0, 0.8)',
    fontWeight: '500',
  },
  button: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 25,
    alignItems: 'center',
  },
  friendsButton: {
    backgroundColor: '#4CAF50',
  },
  publicButton: {
    backgroundColor: '#2196F3',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  postNowButton: {
    backgroundColor: '#2196F3',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  postNowButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
  },
  flipButton: {
    position: 'absolute',
    top: 60,
    right: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
  },
  flipButtonText: {
    fontSize: 24,
  },
  zoomIndicator: {
    position: 'absolute',
    top: 120,
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  zoomText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1C1C1E',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 40,
  },
  modalHeader: {
    alignItems: 'center',
    marginBottom: 24,
  },
  modalHeaderIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255, 107, 157, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 26,
    fontWeight: '700',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 15,
    color: '#999',
    textAlign: 'center',
    fontWeight: '500',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  privacyButtons: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  privacyButton: {
    flex: 1,
    backgroundColor: '#2C2C2E',
    borderRadius: 16,
    padding: 20,
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  privacyButtonIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  privacyButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  privacyButtonSubtext: {
    fontSize: 12,
    color: '#999',
  },
  modalDivider: {
    fontSize: 14,
    fontWeight: '600',
    color: '#666',
    textAlign: 'center',
    marginVertical: 16,
  },
  scheduleButton: {
    backgroundColor: '#FF6B9D',
    borderRadius: 16,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  scheduleButtonIcon: {
    fontSize: 24,
    marginRight: 8,
  },
  scheduleButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#fff',
  },
  cancelButton: {
    padding: 16,
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: 16,
    color: '#999',
  },
  categorySection: {
    marginBottom: 20,
  },
  categorySectionTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  categoryScroll: {
    maxHeight: 80,
  },
  categoryScrollContent: {
    paddingHorizontal: 4,
    gap: 8,
  },
  categoryOption: {
    backgroundColor: '#2C2C2E',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginRight: 8,
    borderWidth: 2,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minWidth: 100,
  },
  categoryIcon: {
    fontSize: 20,
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  categoryNameSelected: {
    fontWeight: '700',
  },
  // New camera feature control styles
  featureControls: {
    position: 'absolute',
    left: 20,
    top: 120,
    gap: 12,
  },
  featureButton: {
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    width: 50,
    height: 50,
    borderRadius: 25,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: 'transparent',
  },
  featureButtonActive: {
    borderColor: '#fff',
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
  },
  featureButtonLabel: {
    color: '#fff',
    fontSize: 9,
    fontWeight: 'bold',
    marginTop: 2,
    position: 'absolute',
    bottom: 2,
  },
  countdownOverlay: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -75 }, { translateY: -75 }],
    width: 150,
    height: 150,
    borderRadius: 75,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 4,
    borderColor: '#fff',
  },
  countdownText: {
    color: '#fff',
    fontSize: 80,
    fontWeight: 'bold',
  },
  flipFeedback: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: [{ translateX: -50 }, { translateY: -50 }],
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  flipFeedbackText: {
    fontSize: 50,
  },
  videoRepliesSection: {
    marginBottom: 24,
  },
  videoRepliesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#2C2C2E',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  videoRepliesIconWrapper: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 107, 157, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoRepliesTextContainer: {
    flex: 1,
  },
  videoRepliesTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 4,
  },
  videoRepliesSubtext: {
    fontSize: 13,
    color: '#999',
  },
  actionButtonsContainer: {
    gap: 12,
    marginBottom: 16,
  },
  postNowButtonModern: {
    backgroundColor: '#FF6B9D',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 20,
    shadowColor: '#FF6B9D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  postNowButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  postNowButtonTextContainer: {
    flex: 1,
  },
  postNowButtonTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 2,
  },
  postNowButtonSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.8)',
    fontWeight: '500',
  },
  scheduleButtonModern: {
    backgroundColor: '#2C2C2E',
    borderRadius: 18,
    paddingVertical: 18,
    paddingHorizontal: 20,
    borderWidth: 2,
    borderColor: '#FF6B9D',
  },
  scheduleButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  scheduleButtonTextContainer: {
    flex: 1,
  },
  scheduleButtonTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 2,
  },
  scheduleButtonSubtitle: {
    fontSize: 13,
    color: '#999',
    fontWeight: '500',
  },
  personalizedBlipSection: {
    marginBottom: 20,
  },
  personalizedBlipBanner: {
    backgroundColor: 'rgba(255, 107, 157, 0.15)',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 157, 0.3)',
  },
  personalizedBlipText: {
    fontSize: 15,
    color: '#fff',
    fontWeight: '500',
    flex: 1,
    lineHeight: 22,
  },
  recipientNames: {
    fontWeight: '700',
    color: '#FF6B9D',
  },
  announcementInfoBanner: {
    backgroundColor: 'rgba(255, 107, 0, 0.15)',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 0, 0.3)',
  },
  announcementInfoText: {
    fontSize: 14,
    color: '#fff',
    fontWeight: '500',
    flex: 1,
    lineHeight: 20,
  },
  announcementOptionsContainer: {
    gap: 16,
    marginBottom: 24,
  },
  announcementOption: {
    backgroundColor: '#2C2C2E',
    borderRadius: 20,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  followersOnlyOption: {
    borderColor: '#34C759',
    backgroundColor: 'rgba(52, 199, 89, 0.15)',
  },
  publicOption: {
    borderColor: '#007AFF',
    backgroundColor: 'rgba(0, 122, 255, 0.15)',
  },
  announcementOptionIconContainer: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  announcementOptionContent: {
    flex: 1,
  },
  announcementOptionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 6,
  },
  announcementOptionSubtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
    lineHeight: 20,
  },
});
