import React, { useState, useRef, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, useColorScheme } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Video, ResizeMode } from 'expo-av';
import { useRouter, useLocalSearchParams } from 'expo-router';
import * as Location from 'expo-location';
import * as FileSystem from 'expo-file-system/legacy';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { uploadVideo } from '../../lib/services/storage';
import { createVideoReply, canUserReplyToBlip } from '../../lib/services/video-replies';
import { supabase } from '../../lib/supabase';
import { logger } from '../../lib/utils/logger';

const MAX_RECORDING_DURATION = 30; // 30 seconds for video replies

export default function VideoReplyCameraScreen() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const colorScheme = useColorScheme();
  const isDark = colorScheme === 'dark';

  // Extract params
  const blipId = params.blipId as string;
  const blipVideoUrl = params.blipVideoUrl as string;
  const blipLatitude = parseFloat(params.blipLatitude as string);
  const blipLongitude = parseFloat(params.blipLongitude as string);

  const [permission, requestPermission] = useCameraPermissions();
  const [isRecording, setIsRecording] = useState(false);
  const [videoUri, setVideoUri] = useState<string | null>(null);
  const [recordingTime, setRecordingTime] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [facing, setFacing] = useState<'back' | 'front'>('front');
  const [zoom, setZoom] = useState(0);
  const [flashMode, setFlashMode] = useState<'off' | 'on' | 'auto' | 'torch'>('off');
  const [capturedLocation, setCapturedLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [canReply, setCanReply] = useState<{ canReply: boolean; remainingReplies: number } | null>(null);

  const cameraRef = useRef<CameraView>(null);
  const videoRef = useRef<Video>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const isRecordingRef = useRef(false);
  const startY = useRef(0);
  const lastTap = useRef<number>(0);

  // Request camera and microphone permissions + check reply eligibility on mount
  useEffect(() => {
    (async () => {
      if (!permission?.granted) {
        await requestPermission();
      }

      // Validate params
      if (!blipId || !blipVideoUrl || isNaN(blipLatitude) || isNaN(blipLongitude)) {
        Alert.alert(
          'Invalid Parameters',
          'Missing required blip information. Please try again.',
          [{ text: 'OK', onPress: () => router.back() }]
        );
        return;
      }

      // Check if user can reply to this blip
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const replyCheck = await canUserReplyToBlip(blipId, user.id);
          setCanReply({
            canReply: replyCheck.canReply,
            remainingReplies: replyCheck.remainingReplies,
          });

          if (!replyCheck.canReply) {
            Alert.alert(
              'Reply Limit Reached',
              'You can only send 2 video replies per blip within 24 hours. Please try again later.',
              [{ text: 'OK', onPress: () => router.back() }]
            );
          }
        }
      } catch (error) {
        logger.error('Error checking reply eligibility:', error);
      }
    })();
  }, []);

  const startRecording = async () => {
    if (!cameraRef.current || isRecordingRef.current) return;

    // Check if user can still reply
    if (canReply && !canReply.canReply) {
      Alert.alert('Reply Limit Reached', 'You have reached your reply limit for this blip.');
      return;
    }

    try {
      // Verify camera permissions
      if (!permission?.granted) {
        Alert.alert('Permission Required', 'Camera permission is required to record video replies.');
        return;
      }

      // Check available storage
      const fileSystemInfo = await FileSystem.getFreeDiskStorageAsync();
      const freeSpaceMB = fileSystemInfo / (1024 * 1024);

      if (freeSpaceMB < 50) {
        Alert.alert(
          'Insufficient Storage',
          `You need at least 50MB of free space to record. You have ${freeSpaceMB.toFixed(1)}MB available.`
        );
        return;
      }

      // Heavy haptic feedback when starting recording
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      // Capture current location
      logger.log('Capturing location at start of recording...');
      const { status: locationStatus } = await Location.requestForegroundPermissionsAsync();

      if (locationStatus !== 'granted') {
        Alert.alert('Permission Denied', 'Location permission is required to send video replies.');
        return;
      }

      const currentLocation = await Location.getCurrentPositionAsync({});
      setCapturedLocation({
        latitude: currentLocation.coords.latitude,
        longitude: currentLocation.coords.longitude,
      });
      logger.log('Location captured:', currentLocation.coords.latitude, currentLocation.coords.longitude);

      isRecordingRef.current = true;
      setIsRecording(true);
      setRecordingTime(0);

      // Start timer
      timerRef.current = setInterval(() => {
        setRecordingTime((prev) => {
          if (prev >= MAX_RECORDING_DURATION - 1) {
            stopRecording();
            return MAX_RECORDING_DURATION;
          }
          return prev + 1;
        });
      }, 1000);

      const video = await cameraRef.current.recordAsync({
        maxDuration: MAX_RECORDING_DURATION,
      });

      if (video && video.uri) {
        setVideoUri(video.uri);
      } else {
        throw new Error('Recording completed but no video URI returned');
      }
    } catch (error) {
      logger.error('Error recording video:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';

      if (errorMessage.includes('storage') || errorMessage.includes('space')) {
        Alert.alert('Storage Error', 'Insufficient storage space to record video.');
      } else if (errorMessage.includes('permission') || errorMessage.includes('microphone')) {
        Alert.alert('Permission Error', 'Microphone permission is required to record videos with audio.');
      } else {
        Alert.alert('Recording Failed', 'An error occurred while recording. Please try again.');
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
      // Always clean up state and timer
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

  const handleScreenDoubleTap = async () => {
    const now = Date.now();
    const DOUBLE_TAP_DELAY = 500;

    if (now - lastTap.current < DOUBLE_TAP_DELAY && isRecordingRef.current) {
      // Flip camera while recording
      try {
        await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      setFacing(current => (current === 'back' ? 'front' : 'back'));
      lastTap.current = 0;
    } else {
      lastTap.current = now;
    }
  };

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

  const toggleCameraFacing = async () => {
    // Don't flip if recording - use double tap instead
    if (isRecordingRef.current) return;

    try {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } catch (error) {
      // Haptics may not be available on all devices
    }

    setFacing(current => (current === 'back' ? 'front' : 'back'));
  };

  const handleRetake = () => {
    setVideoUri(null);
    setRecordingTime(0);
  };

  const handleSendReply = async () => {
    if (!videoUri || !capturedLocation) return;

    // Store videoUri for cleanup
    const recordedVideoUri = videoUri;

    // Pause video before uploading
    if (videoRef.current) {
      await videoRef.current.pauseAsync();
    }

    setIsUploading(true);

    try {
      logger.log('Starting video reply upload process...');

      // Check if user is authenticated
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        Alert.alert('Authentication Required', 'Please sign in to send video replies.');
        setIsUploading(false);
        return;
      }

      logger.log('User authenticated:', user.id);

      // Upload video to Supabase Storage in video-replies folder
      logger.log('Uploading video reply...');
      const uploadPromise = uploadVideo(videoUri, `video-replies/${user.id}`);
      const timeoutPromise = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Upload timed out after 2 minutes')), 120000);
      });

      const { videoUrl, thumbnailUrl, filePath } = await Promise.race([uploadPromise, timeoutPromise]);
      logger.log('Video reply uploaded successfully');

      // Create video reply in database
      logger.log('Creating video reply in database...');
      await createVideoReply({
        blip_id: blipId,
        video_url: videoUrl,
        thumbnail_url: thumbnailUrl,
        location_lat: capturedLocation.latitude,
        location_lon: capturedLocation.longitude,
      });

      // CLEANUP: Delete original recorded video file
      try {
        await FileSystem.deleteAsync(recordedVideoUri, { idempotent: true });
        logger.log('Cleaned up recorded video file');
      } catch (cleanupError) {
        logger.warn('Failed to cleanup recorded video:', cleanupError);
      }

      // Success haptic feedback
      try {
        await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch (error) {
        // Haptics may not be available on all devices
      }

      logger.log('Video reply sent successfully, navigating back...');

      // Show success message
      Alert.alert(
        'Reply Sent!',
        'Your video reply has been sent successfully.',
        [{ text: 'OK', onPress: () => router.back() }]
      );
    } catch (error) {
      logger.error('Error sending video reply:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';

      // Check if it's a rate limit error
      if (errorMessage.includes('reply limit') || errorMessage.includes('2 video replies')) {
        Alert.alert('Reply Limit Reached', errorMessage);
      } else {
        Alert.alert('Upload Failed', `Failed to send video reply: ${errorMessage}\n\nPlease try again.`);
      }

      // Don't delete video on error so user can retry
      setIsUploading(false);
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

      // Unload video for proper memory cleanup
      if (videoRef.current) {
        videoRef.current.unloadAsync().catch(() => {});
      }
    };
  }, []);

  if (!permission) {
    return (
      <View style={[styles.container, isDark && styles.containerDark]}>
        <Text style={[styles.text, isDark && styles.textDark]}>Requesting camera permission...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[styles.container, isDark && styles.containerDark]}>
        <Text style={[styles.text, isDark && styles.textDark]}>Camera permission is required</Text>
        <TouchableOpacity style={styles.button} onPress={requestPermission}>
          <Text style={styles.buttonText}>Grant Permission</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Show preview after recording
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

        {/* Header Info */}
        <View style={styles.previewHeader}>
          <Text style={styles.previewHeaderText}>Video Reply Preview</Text>
          <Text style={styles.previewSubtext}>{recordingTime}s recording</Text>
        </View>

        {/* Cancel Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={handleRetake}
          disabled={isUploading}
        >
          <Ionicons name="arrow-back" size={24} color="#fff" />
          <Text style={styles.backButtonText}>Retake</Text>
        </TouchableOpacity>

        {/* Action Buttons */}
        <View style={styles.previewControls}>
          <TouchableOpacity
            style={[styles.actionButton, styles.retakeButton]}
            onPress={handleRetake}
            disabled={isUploading}
          >
            <Ionicons name="refresh" size={24} color="#fff" />
            <Text style={styles.actionButtonText}>Retake</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.actionButton, styles.sendButton]}
            onPress={handleSendReply}
            disabled={isUploading}
          >
            {isUploading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name="send" size={24} color="#fff" />
                <Text style={styles.actionButtonText}>Send Reply</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        {isUploading && (
          <View style={styles.uploadingOverlay}>
            <ActivityIndicator size="large" color="#fff" />
            <Text style={styles.uploadingText}>Sending reply...</Text>
          </View>
        )}
      </View>
    );
  }

  // Camera view
  return (
    <View style={styles.container}>
      <CameraView
        style={styles.camera}
        ref={cameraRef}
        mode="video"
        facing={facing}
        zoom={zoom}
        flash={flashMode}
        enableTorch={flashMode === 'torch'}
      />

      {/* Front Camera Flash Overlay */}
      {facing === 'front' && flashMode !== 'off' && (
        <View style={styles.frontFlashOverlay} pointerEvents="none" />
      )}

      <View style={styles.touchBlocker} pointerEvents="box-none">
        <TouchableOpacity
          activeOpacity={1}
          onPress={handleScreenDoubleTap}
          style={styles.doubleTapArea}
        >
          {/* Header Info */}
          <View style={styles.header}>
            <Text style={styles.headerText}>Reply to Blip</Text>
            {canReply && canReply.remainingReplies > 0 && (
              <Text style={styles.remainingText}>
                {canReply.remainingReplies} {canReply.remainingReplies === 1 ? 'reply' : 'replies'} remaining
              </Text>
            )}
          </View>

          {isRecording && (
            <View style={styles.recordingIndicator} pointerEvents="none">
              <View style={styles.recordingDot} />
              <Text style={styles.recordingText}>
                Recording: {recordingTime}s / {MAX_RECORDING_DURATION}s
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
          <Text style={styles.recordHint}>Hold to record reply</Text>
        </View>

        {/* Back/Cancel Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => router.back()}
        >
          <Ionicons name="close" size={24} color="#fff" />
          <Text style={styles.backButtonText}>Cancel</Text>
        </TouchableOpacity>

        {/* Flip Camera Button */}
        <TouchableOpacity
          style={styles.flipButton}
          onPress={toggleCameraFacing}
        >
          <Ionicons name="camera-reverse" size={28} color="#fff" />
        </TouchableOpacity>

        {/* Flash Toggle */}
        <View style={styles.featureControls}>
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
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  containerDark: {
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
  textDark: {
    color: '#fff',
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
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
  },
  video: {
    flex: 1,
  },
  header: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
  },
  headerText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  remainingText: {
    color: '#FFD700',
    fontSize: 12,
    marginTop: 4,
  },
  previewHeader: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 20,
  },
  previewHeaderText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  previewSubtext: {
    color: '#ccc',
    fontSize: 12,
    marginTop: 4,
  },
  recordingIndicator: {
    position: 'absolute',
    top: 130,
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
    bottom: 40,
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
  recordHint: {
    color: '#fff',
    fontSize: 14,
    marginTop: 12,
    textAlign: 'center',
  },
  backButton: {
    position: 'absolute',
    top: 60,
    left: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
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
  zoomIndicator: {
    position: 'absolute',
    top: 200,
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
  previewControls: {
    position: 'absolute',
    bottom: 40,
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'space-around',
    gap: 16,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 25,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
  },
  retakeButton: {
    backgroundColor: '#666',
  },
  sendButton: {
    backgroundColor: '#2196F3',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  button: {
    backgroundColor: '#2196F3',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderRadius: 25,
    alignItems: 'center',
    marginTop: 20,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  featureControls: {
    position: 'absolute',
    left: 20,
    top: 130,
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
  uploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  uploadingText: {
    color: '#fff',
    fontSize: 18,
    marginTop: 16,
    fontWeight: 'bold',
  },
});
