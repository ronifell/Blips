/**
 * ============================================================================
 * POSTING FLOW HOOK EXAMPLE
 * ============================================================================
 *
 * Example React hook for managing posting flow state in camera screens.
 * This is a TEMPLATE - copy and customize for your app's needs.
 *
 * Features:
 * - State management for posting flow
 * - Pre-recording validation
 * - Post creation with error handling
 * - Active announcement deletion
 * - Loading states
 *
 * Usage:
 * ```typescript
 * const {
 *   postingState,
 *   selectedVisibility,
 *   setSelectedVisibility,
 *   checkCanPost,
 *   createPost,
 *   deleteActiveAnnouncement,
 *   reset,
 * } = usePostingFlow();
 * ```
 * ============================================================================
 */

import { useState, useCallback } from 'react';
import { Alert } from 'react-native';
import {
  PostInput,
  PostResult,
  PostVisibility,
  PostingState,
  PostingStatus,
  PostError,
  getInitialPostingState,
  getPostErrorMessage,
  getPostSuccessMessage,
} from '@/types/postingFlow';
import {
  createPost as createPostService,
  canUserPost,
} from '@/lib/services/postingFlow';
import { deleteAnnouncement } from '@/lib/services/announcements';
import { supabase } from '@/lib/supabase';
import { logger } from '@/lib/utils/logger';

/**
 * Hook return type
 */
interface UsePostingFlowReturn {
  /** Current posting state */
  postingState: PostingState;

  /** Selected visibility option */
  selectedVisibility: PostVisibility | null;

  /** Set visibility option */
  setSelectedVisibility: (visibility: PostVisibility) => void;

  /** Check if user can post with current visibility */
  checkCanPost: () => Promise<boolean>;

  /** Create a post */
  createPost: (input: Omit<PostInput, 'visibility'>) => Promise<PostResult>;

  /** Delete active announcement and allow new post */
  deleteActiveAnnouncement: () => Promise<boolean>;

  /** Reset posting state */
  reset: () => void;

  /** Whether currently checking, uploading, or posting */
  isLoading: boolean;
}

/**
 * Custom hook for managing posting flow
 */
export function usePostingFlow(): UsePostingFlowReturn {
  const [postingState, setPostingState] = useState<PostingState>(getInitialPostingState());
  const [selectedVisibility, setSelectedVisibility] = useState<PostVisibility | null>(null);

  /**
   * Update posting status
   */
  const updateStatus = useCallback((status: PostingStatus) => {
    setPostingState((prev) => ({ ...prev, status }));
  }, []);

  /**
   * Update error state
   */
  const updateError = useCallback((error: PostError, errorMessage: string, additionalData?: Partial<PostingState>) => {
    setPostingState((prev) => ({
      ...prev,
      status: 'error',
      error,
      errorMessage,
      ...additionalData,
    }));
  }, []);

  /**
   * Clear error state
   */
  const clearError = useCallback(() => {
    setPostingState((prev) => ({
      ...prev,
      error: null,
      errorMessage: null,
      timeRemainingSeconds: null,
      activeAnnouncementId: null,
    }));
  }, []);

  /**
   * Check if user can post with current visibility
   * Returns true if can post, false otherwise
   */
  const checkCanPost = useCallback(async (): Promise<boolean> => {
    try {
      logger.log('[usePostingFlow] Checking if can post');
      updateStatus('checking');
      clearError();

      // Get current user
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        updateError('unauthorized', 'Please log in to post');
        Alert.alert('Error', 'Please log in to post');
        return false;
      }

      // Check if visibility is selected
      if (!selectedVisibility) {
        updateError('validation_error', 'Please select visibility');
        Alert.alert('Error', 'Please select visibility option');
        return false;
      }

      // Check if can post
      const canPost = await canUserPost(user.id, selectedVisibility);

      if (canPost.success) {
        logger.log('[usePostingFlow] Can post');
        updateStatus('idle');
        return true;
      } else {
        // Cannot post - update error state
        logger.warn('[usePostingFlow] Cannot post:', canPost.message);
        updateError(
          canPost.error as PostError || 'unknown_error',
          canPost.message || 'Cannot post',
          {
            timeRemainingSeconds: canPost.timeRemainingSeconds,
            activeAnnouncementId: canPost.activeAnnouncementId,
          }
        );

        // Show alert with options
        if (canPost.error === 'active_announcement_exists') {
          Alert.alert(
            'Active Announcement',
            canPost.message,
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete & Post New',
                style: 'destructive',
                onPress: async () => {
                  const deleted = await deleteActiveAnnouncementInternal(canPost.activeAnnouncementId!);
                  if (deleted) {
                    // Retry check
                    return await checkCanPost();
                  }
                },
              },
            ]
          );
        } else {
          Alert.alert('Cannot Post', canPost.message);
        }

        return false;
      }
    } catch (error) {
      logger.error('[usePostingFlow] Error checking can post:', error);
      updateError('network_error', 'Failed to check posting eligibility');
      Alert.alert('Error', 'Failed to check posting eligibility. Please try again.');
      return false;
    }
  }, [selectedVisibility, updateStatus, updateError, clearError]);

  /**
   * Create a post with selected visibility
   */
  const createPost = useCallback(async (
    input: Omit<PostInput, 'visibility'>
  ): Promise<PostResult> => {
    try {
      logger.log('[usePostingFlow] Creating post');

      if (!selectedVisibility) {
        const error: PostResult = {
          success: false,
          error: 'validation_error',
          message: 'Please select visibility',
        };
        updateError('validation_error', error.message!);
        Alert.alert('Error', error.message);
        return error;
      }

      updateStatus('posting');
      clearError();

      // Create post
      const result = await createPostService({
        ...input,
        visibility: selectedVisibility,
      });

      if (result.success) {
        logger.log('[usePostingFlow] Post created successfully');
        updateStatus('success');

        // Show success message
        const successMessage = getPostSuccessMessage(selectedVisibility);
        Alert.alert('Success!', successMessage);

        return result;
      } else {
        // Post failed
        logger.error('[usePostingFlow] Post failed:', result.error);
        updateError(
          result.error!,
          result.message!,
          {
            timeRemainingSeconds: result.timeRemainingSeconds,
            activeAnnouncementId: result.activeAnnouncementId,
          }
        );

        // Show error alert
        const errorMessage = getPostErrorMessage(result.error!, result.timeRemainingSeconds);
        Alert.alert('Error', errorMessage, [
          { text: 'OK', style: 'cancel' },
          ...(result.error === 'active_announcement_exists'
            ? [
                {
                  text: 'Delete Active Announcement',
                  style: 'destructive' as const,
                  onPress: async () => {
                    await deleteActiveAnnouncementInternal(result.activeAnnouncementId!);
                  },
                },
              ]
            : []),
        ]);

        return result;
      }
    } catch (error) {
      logger.error('[usePostingFlow] Error creating post:', error);
      const errorResult: PostResult = {
        success: false,
        error: 'unknown_error',
        message: 'An unexpected error occurred',
      };
      updateError('unknown_error', errorResult.message!);
      Alert.alert('Error', errorResult.message);
      return errorResult;
    }
  }, [selectedVisibility, updateStatus, updateError, clearError]);

  /**
   * Delete active announcement (internal function)
   */
  const deleteActiveAnnouncementInternal = useCallback(async (
    announcementId: string
  ): Promise<boolean> => {
    try {
      logger.log('[usePostingFlow] Deleting active announcement:', announcementId);

      const deleted = await deleteAnnouncement(announcementId);

      if (deleted) {
        logger.log('[usePostingFlow] Active announcement deleted');
        clearError();
        Alert.alert('Deleted', 'Your active announcement has been deleted. You can now post a new one.');
        return true;
      } else {
        logger.error('[usePostingFlow] Failed to delete announcement');
        Alert.alert('Error', 'Failed to delete announcement. Please try again.');
        return false;
      }
    } catch (error) {
      logger.error('[usePostingFlow] Error deleting announcement:', error);
      Alert.alert('Error', 'Failed to delete announcement. Please try again.');
      return false;
    }
  }, [clearError]);

  /**
   * Delete active announcement (public function)
   */
  const deleteActiveAnnouncementPublic = useCallback(async (): Promise<boolean> => {
    if (!postingState.activeAnnouncementId) {
      Alert.alert('Error', 'No active announcement to delete');
      return false;
    }

    return await deleteActiveAnnouncementInternal(postingState.activeAnnouncementId);
  }, [postingState.activeAnnouncementId, deleteActiveAnnouncementInternal]);

  /**
   * Reset posting state
   */
  const reset = useCallback(() => {
    logger.log('[usePostingFlow] Resetting state');
    setPostingState(getInitialPostingState());
    setSelectedVisibility(null);
  }, []);

  /**
   * Computed loading state
   */
  const isLoading = ['checking', 'uploading', 'posting'].includes(postingState.status);

  return {
    postingState,
    selectedVisibility,
    setSelectedVisibility,
    checkCanPost,
    createPost,
    deleteActiveAnnouncement: deleteActiveAnnouncementPublic,
    reset,
    isLoading,
  };
}

/**
 * ============================================================================
 * USAGE EXAMPLE
 * ============================================================================
 *
 * ```typescript
 * import { usePostingFlow } from '@/hooks/usePostingFlow';
 * import { View, Button, Text } from 'react-native';
 *
 * function CameraScreen() {
 *   const {
 *     postingState,
 *     selectedVisibility,
 *     setSelectedVisibility,
 *     checkCanPost,
 *     createPost,
 *     isLoading,
 *   } = usePostingFlow();
 *
 *   const handleStartRecording = async () => {
 *     // Check before starting
 *     const canPost = await checkCanPost();
 *     if (!canPost) return;
 *
 *     // Start recording...
 *   };
 *
 *   const handleFinishRecording = async (videoUrl: string, thumbnailUrl: string) => {
 *     const result = await createPost({
 *       videoUrl,
 *       thumbnailUrl,
 *       latitude: currentLat,
 *       longitude: currentLng,
 *     });
 *
 *     if (result.success) {
 *       // Navigate to feed
 *       navigation.navigate('Feed');
 *     }
 *   };
 *
 *   return (
 *     <View>
 *       <Button
 *         title="Public"
 *         onPress={() => setSelectedVisibility('public')}
 *         disabled={isLoading}
 *       />
 *       <Button
 *         title="Followers Only"
 *         onPress={() => setSelectedVisibility('followers_only')}
 *         disabled={isLoading}
 *       />
 *       <Button
 *         title="Start Recording"
 *         onPress={handleStartRecording}
 *         disabled={isLoading || !selectedVisibility}
 *       />
 *       {isLoading && <Text>Loading...</Text>}
 *       {postingState.error && <Text>{postingState.errorMessage}</Text>}
 *     </View>
 *   );
 * }
 * ```
 * ============================================================================
 */
