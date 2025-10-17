import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Modal, ScrollView } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Video, ResizeMode } from 'expo-av';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import * as MediaLibrary from 'expo-media-library';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { uploadVideo } from '../../lib/services/storage';
import { createBlip } from '../../lib/services/blips';
import { supabase } from '../../lib/supabase';
import { logger } from '../../lib/utils/logger';
import { getUserCategories } from '../../services/categoryService';
import { Category } from '../../types/category';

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
  const cameraRef = useRef<CameraView>(null);
  const videoRef = useRef<Video>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isRecordingRef = useRef(false);
  const startY = useRef(0);
  const lastTap = useRef<number>(0);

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

  const startRecording = async () => {
    if (!cameraRef.current || isRecordingRef.current) return;

    try {
      // Verify camera permissions again (they might have been revoked)
      if (!permission?.granted) {
        Alert.alert('Permission Required', 'Camera permission is required to record videos.');
        return;
      }

      // Heavy haptic feedback when starting recording
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch (error) {
        // Haptics may not be available on all devices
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

      const video = await cameraRef.current.recordAsync({
        maxDuration: maxDuration,
        mute: false,
      });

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

  const handlePressIn = (evt: any) => {
    startY.current = evt.nativeEvent.pageY;
    startRecording();
  };

  const handlePressOut = () => {
    stopRecording();
    setZoom(0);
  };

  const handleTouchMove = (evt: any) => {
    if (!isRecordingRef.current) return;
    const deltaY = startY.current - evt.nativeEvent.pageY;
    const zoomLevel = Math.max(0, Math.min(1, deltaY / 500));
    setZoom(zoomLevel);
  };

  const handleScreenDoubleTap = () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 300;

    if (now - lastTap.current < DOUBLE_TAP_DELAY && isRecordingRef.current) {
      // Flip camera while recording
      setFacing(current => (current === 'back' ? 'front' : 'back'));
      lastTap.current = 0;
    } else {
      lastTap.current = now;
    }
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

    setSelectedPrivacy(privacy);
    setShowPostOptionsModal(true);
  };

  const handleScheduleForLater = async () => {
    if (!videoUri || !selectedPrivacy) return;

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
        visibility: selectedPrivacy,
        categoryId: selectedCategory || undefined,
      },
    });
  };

  const handlePostNow = async () => {
    if (!videoUri || !selectedPrivacy) return;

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
      // Save blip to database with visibility and category
      await createBlip({
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        latitude: capturedLocation.latitude,
        longitude: capturedLocation.longitude,
        duration: recordingTime,
        visibility: selectedPrivacy,
        is_scheduled: false,
        category_id: selectedCategory || undefined, // Include selected category
      });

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
      router.replace('/tabs');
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

        {/* Privacy Selection Buttons */}
        <View style={styles.previewControls}>
          <TouchableOpacity
            style={[styles.button, styles.friendsButton]}
            onPress={() => handlePrivacySelection('friends_only')}
            disabled={isUploading}
          >
            <Text style={styles.buttonText}>Friends Only</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.publicButton]}
            onPress={() => handlePrivacySelection('public')}
            disabled={isUploading}
          >
            <Text style={styles.buttonText}>Post Public</Text>
          </TouchableOpacity>
        </View>

        {/* Post Options Modal */}
        <Modal
          visible={showPostOptionsModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowPostOptionsModal(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <Text style={styles.modalTitle}>When to Post?</Text>

              {/* Category Selector */}
              {categories.length > 0 && (
                <View style={styles.categorySection}>
                  <Text style={styles.categorySectionTitle}>Select Category:</Text>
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

              {/* Schedule Button */}
              <TouchableOpacity
                style={styles.scheduleButton}
                onPress={handleScheduleForLater}
              >
                <Text style={styles.scheduleButtonIcon}>🕐</Text>
                <Text style={styles.scheduleButtonText}>Schedule for Later</Text>
              </TouchableOpacity>

              <Text style={styles.modalDivider}>OR</Text>

              {/* Post Now Button */}
              <TouchableOpacity
                style={styles.postNowButton}
                onPress={handlePostNow}
                disabled={isUploading}
              >
                {isUploading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.postNowButtonText}>Post Now</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => setShowPostOptionsModal(false)}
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
      />

      <View style={styles.touchBlocker} pointerEvents="box-none">
        <TouchableOpacity
          activeOpacity={1}
          onPress={handleScreenDoubleTap}
          style={styles.doubleTapArea}
        >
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
        </TouchableOpacity>

        <View
          style={styles.controls}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => true}
          onResponderGrant={handlePressIn}
          onResponderMove={handleTouchMove}
          onResponderRelease={handlePressOut}
        >
          <View style={styles.recordButton}>
            <View style={[styles.recordButtonInner, isRecording && styles.recordingActive]} />
          </View>
        </View>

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
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: 16,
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
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#1C1C1E',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 24,
    paddingBottom: 40,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 8,
  },
  modalSubtitle: {
    fontSize: 16,
    color: '#999',
    textAlign: 'center',
    marginBottom: 24,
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
    fontSize: 16,
    fontWeight: '600',
    color: '#fff',
    marginBottom: 12,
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
});
