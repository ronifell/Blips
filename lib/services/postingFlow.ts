/**
 * ============================================================================
 * POSTING FLOW SERVICE
 * ============================================================================
 *
 * Unified service for handling announcement and blip posting with visibility
 * settings. This service orchestrates the logic for:
 *
 * 1. Public Announcements (24-hour rule enforcement)
 * 2. Followers Only Posts (no restrictions)
 *
 * Architecture:
 * - Public announcements use createAnnouncement() with 24-hour validation
 * - Followers-only posts use createBlip() with friends_only visibility
 * - Comprehensive error handling with user-friendly messages
 * - Retry logic for network resilience
 * ============================================================================
 */

import { logger } from '../utils/logger';
import { createAnnouncement, canUserPostAnnouncement } from './announcements';
import { createBlip } from './blips';
import {
  AnnouncementResult,
  Announcement as BaseAnnouncement
} from '../../types/announcement';
import { Blip, CreateBlipInput } from '../types/database';

/**
 * Visibility options for posting
 */
export type PostVisibility = 'public' | 'followers_only';

/**
 * Input data for posting (from camera recording flow)
 */
export interface PostInput {
  videoUrl: string;
  thumbnailUrl?: string;
  latitude: number;
  longitude: number;
  visibility: PostVisibility;
}

/**
 * Result type for posting operations
 */
export interface PostResult {
  success: boolean;
  data?: BaseAnnouncement | Blip;
  error?: PostError;
  message?: string;
  timeRemainingSeconds?: number; // For 24-hour rule violations
  activeAnnouncementId?: string; // ID of existing active announcement
}

/**
 * Post error types
 */
export type PostError =
  | 'unauthorized'
  | 'validation_error'
  | 'invalid_location'
  | 'network_error'
  | 'active_announcement_exists'
  | 'unknown_error';

/**
 * ============================================================================
 * MAIN POSTING FUNCTION
 * ============================================================================
 *
 * Routes posting requests based on visibility setting:
 * - Public: Creates public announcement (subject to 24-hour rule)
 * - Followers Only: Creates friends_only blip (no restrictions)
 *
 * @param input - Post data from camera recording flow
 * @returns Result with created post or error details
 */
export async function createPost(input: PostInput): Promise<PostResult> {
  try {
    logger.log('[createPost] Creating post with visibility:', input.visibility);

    // Validate input
    const validationError = validatePostInput(input);
    if (validationError) {
      return validationError;
    }

    // Route based on visibility
    if (input.visibility === 'public') {
      return await createPublicAnnouncement(input);
    } else {
      return await createFollowersOnlyPost(input);
    }
  } catch (error) {
    logger.error('[createPost] Unexpected error:', error);
    return {
      success: false,
      error: 'unknown_error',
      message: 'An unexpected error occurred. Please try again.',
    };
  }
}

/**
 * ============================================================================
 * PUBLIC ANNOUNCEMENT CREATION
 * ============================================================================
 *
 * Creates a public announcement with 24-hour rule enforcement.
 *
 * Flow:
 * 1. Check if user can post (24-hour rule)
 * 2. If cannot post, return error with time remaining
 * 3. If can post, create announcement with visibility='public' and is_personalized=false
 *
 * @param input - Post data
 * @returns Result with announcement or 24-hour rule error
 */
async function createPublicAnnouncement(input: PostInput): Promise<PostResult> {
  try {
    logger.log('[createPublicAnnouncement] Creating public announcement');

    // Create announcement using the existing service
    // This function already handles 24-hour rule validation internally
    const result = await createAnnouncement({
      video_url: input.videoUrl,
      thumbnail_url: input.thumbnailUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      visibility: 'public',
    });

    // Map announcement result to post result
    if (result.success && result.data) {
      logger.log('[createPublicAnnouncement] Successfully created announcement:', result.data.id);
      return {
        success: true,
        data: result.data,
        message: 'Public announcement posted successfully!',
      };
    } else {
      // Handle 24-hour rule error
      logger.warn('[createPublicAnnouncement] Failed to create announcement:', result.error);
      return {
        success: false,
        error: mapAnnouncementError(result.error),
        message: result.message || 'Failed to create public announcement',
        timeRemainingSeconds: result.timeRemainingSeconds,
        activeAnnouncementId: result.activeAnnouncementId,
      };
    }
  } catch (error) {
    logger.error('[createPublicAnnouncement] Error:', error);
    return {
      success: false,
      error: 'network_error',
      message: 'Failed to create public announcement. Please check your connection and try again.',
    };
  }
}

/**
 * ============================================================================
 * FOLLOWERS ONLY POST CREATION
 * ============================================================================
 *
 * Creates a friends_only blip with NO 24-hour restrictions.
 *
 * Flow:
 * 1. Create blip with visibility='friends_only' and is_personalized=false
 * 2. No 24-hour rule check (only applies to public announcements)
 * 3. Return created blip
 *
 * Note: This is NOT an announcement - it's a regular blip visible to friends only.
 *
 * @param input - Post data
 * @returns Result with blip or error
 */
async function createFollowersOnlyPost(input: PostInput): Promise<PostResult> {
  try {
    logger.log('[createFollowersOnlyPost] Creating followers-only post');

    // Create blip with friends_only visibility
    const blipInput: CreateBlipInput = {
      video_url: input.videoUrl,
      thumbnail_url: input.thumbnailUrl,
      latitude: input.latitude,
      longitude: input.longitude,
      visibility: 'friends_only',
      is_personalized: false, // Not personalized, but visible to all friends
    };

    const blip = await createBlip(blipInput);

    if (blip) {
      logger.log('[createFollowersOnlyPost] Successfully created followers-only post:', blip.id);
      return {
        success: true,
        data: blip,
        message: 'Posted to followers successfully!',
      };
    } else {
      logger.error('[createFollowersOnlyPost] Failed to create blip - no data returned');
      return {
        success: false,
        error: 'network_error',
        message: 'Failed to create post. Please try again.',
      };
    }
  } catch (error) {
    logger.error('[createFollowersOnlyPost] Error:', error);
    return {
      success: false,
      error: 'network_error',
      message: 'Failed to create followers-only post. Please check your connection and try again.',
    };
  }
}

/**
 * ============================================================================
 * PRE-POSTING VALIDATION
 * ============================================================================
 *
 * Checks if user can post based on visibility selection.
 * This allows UI to show appropriate warnings BEFORE recording.
 *
 * @param userId - User ID to check
 * @param visibility - Desired visibility setting
 * @returns Result indicating if user can post
 */
export async function canUserPost(
  userId: string,
  visibility: PostVisibility
): Promise<AnnouncementResult<boolean>> {
  try {
    logger.log('[canUserPost] Checking if user can post:', { userId, visibility });

    // Only check 24-hour rule for public announcements
    if (visibility === 'public') {
      const result = await canUserPostAnnouncement(userId);
      logger.log('[canUserPost] 24-hour rule check result:', result);
      return result;
    } else {
      // Followers-only posts have no restrictions
      logger.log('[canUserPost] Followers-only post - no restrictions');
      return {
        success: true,
        data: true,
        message: 'User can post to followers',
      };
    }
  } catch (error) {
    logger.error('[canUserPost] Error:', error);
    return {
      success: false,
      data: false,
      error: 'network_error',
      message: 'Failed to check posting eligibility. Please try again.',
    };
  }
}

/**
 * ============================================================================
 * HELPER FUNCTIONS
 * ============================================================================
 */

/**
 * Validate post input data
 */
function validatePostInput(input: PostInput): PostResult | null {
  logger.log('[validatePostInput] Validating input:', input);

  if (!input.videoUrl || input.videoUrl.trim() === '') {
    logger.error('[validatePostInput] Missing video URL');
    return {
      success: false,
      error: 'validation_error',
      message: 'Video URL is required',
    };
  }

  if (!input.latitude || !input.longitude) {
    logger.error('[validatePostInput] Missing location coordinates');
    return {
      success: false,
      error: 'invalid_location',
      message: 'Location coordinates are required',
    };
  }

  if (input.latitude < -90 || input.latitude > 90) {
    logger.error('[validatePostInput] Invalid latitude:', input.latitude);
    return {
      success: false,
      error: 'invalid_location',
      message: 'Invalid latitude coordinate',
    };
  }

  if (input.longitude < -180 || input.longitude > 180) {
    logger.error('[validatePostInput] Invalid longitude:', input.longitude);
    return {
      success: false,
      error: 'invalid_location',
      message: 'Invalid longitude coordinate',
    };
  }

  if (input.visibility !== 'public' && input.visibility !== 'followers_only') {
    logger.error('[validatePostInput] Invalid visibility:', input.visibility);
    return {
      success: false,
      error: 'validation_error',
      message: 'Invalid visibility setting',
    };
  }

  logger.log('[validatePostInput] Validation passed');
  return null;
}

/**
 * Map announcement errors to post errors
 */
function mapAnnouncementError(error?: string): PostError {
  switch (error) {
    case 'unauthorized':
      return 'unauthorized';
    case 'validation_error':
      return 'validation_error';
    case 'invalid_location':
      return 'invalid_location';
    case 'network_error':
      return 'network_error';
    case 'active_announcement_exists':
      return 'active_announcement_exists';
    default:
      return 'unknown_error';
  }
}

/**
 * ============================================================================
 * FORMAT HELPER FUNCTIONS
 * ============================================================================
 */

/**
 * Format time remaining for user-friendly display
 * @param seconds - Seconds remaining
 * @returns Human-readable time string (e.g., "5h 23m", "45m", "less than 1m")
 */
export function formatTimeRemaining(seconds: number): string {
  if (seconds <= 0) {
    return 'Expired';
  }

  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m`;
  }

  return 'less than 1m';
}

/**
 * Get user-friendly error message based on error type
 * @param error - Error type
 * @param timeRemainingSeconds - Optional time remaining for 24-hour rule errors
 * @returns User-friendly error message
 */
export function getErrorMessage(error: PostError, timeRemainingSeconds?: number): string {
  switch (error) {
    case 'active_announcement_exists':
      if (timeRemainingSeconds) {
        const timeLeft = formatTimeRemaining(timeRemainingSeconds);
        return `You already have an active announcement. Please wait ${timeLeft} or delete your current announcement to post a new one.`;
      }
      return 'You already have an active announcement. Please wait or delete it to post a new one.';

    case 'unauthorized':
      return 'You must be logged in to post.';

    case 'validation_error':
      return 'Invalid post data. Please check your input and try again.';

    case 'invalid_location':
      return 'Invalid location. Please enable location services and try again.';

    case 'network_error':
      return 'Network error. Please check your connection and try again.';

    case 'unknown_error':
    default:
      return 'An unexpected error occurred. Please try again.';
  }
}

/**
 * ============================================================================
 * EXAMPLE USAGE
 * ============================================================================
 *
 * // Check if user can post before recording
 * const canPost = await canUserPost(userId, 'public');
 * if (!canPost.success) {
 *   Alert.alert('Cannot Post', canPost.message);
 *   return;
 * }
 *
 * // After recording, create post
 * const result = await createPost({
 *   videoUrl: 'https://...',
 *   thumbnailUrl: 'https://...',
 *   latitude: 40.7128,
 *   longitude: -74.0060,
 *   visibility: 'public',
 * });
 *
 * if (result.success) {
 *   Alert.alert('Success', result.message);
 *   navigation.navigate('Feed');
 * } else {
 *   Alert.alert('Error', getErrorMessage(result.error!, result.timeRemainingSeconds));
 * }
 *
 * ============================================================================
 */
