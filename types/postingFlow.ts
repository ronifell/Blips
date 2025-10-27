/**
 * ============================================================================
 * POSTING FLOW TYPE DEFINITIONS
 * ============================================================================
 *
 * Type definitions for the unified posting flow that handles both:
 * - Public announcements (24-hour rule)
 * - Followers-only posts (no restrictions)
 *
 * These types are used by the postingFlow service and UI components.
 * ============================================================================
 */

import { Announcement } from './announcement';
import { Blip } from '../lib/types/database';

/**
 * Visibility options for posting
 *
 * - 'public': Creates a public announcement (24-hour rule applies)
 * - 'followers_only': Creates a friends_only blip (no restrictions)
 */
export type PostVisibility = 'public' | 'followers_only';

/**
 * Input data for creating a post
 * Captures all data needed from the camera recording flow
 */
export interface PostInput {
  /** URL of the uploaded video */
  videoUrl: string;

  /** Optional thumbnail URL for the video */
  thumbnailUrl?: string;

  /** Latitude coordinate where video was recorded */
  latitude: number;

  /** Longitude coordinate where video was recorded */
  longitude: number;

  /** Visibility setting for the post */
  visibility: PostVisibility;
}

/**
 * Post error types
 * Covers all possible error scenarios during posting
 */
export type PostError =
  | 'unauthorized'              // User not authenticated
  | 'validation_error'          // Invalid input data
  | 'invalid_location'          // Missing or invalid coordinates
  | 'network_error'             // Network/connection failure
  | 'active_announcement_exists' // 24-hour rule violation
  | 'unknown_error';            // Unexpected error

/**
 * Result type for posting operations
 * Returns either success with data or error with details
 */
export interface PostResult {
  /** Whether the operation succeeded */
  success: boolean;

  /** The created post (announcement or blip) */
  data?: Announcement | Blip;

  /** Error type if operation failed */
  error?: PostError;

  /** User-friendly error or success message */
  message?: string;

  /** Time remaining in seconds for 24-hour rule errors */
  timeRemainingSeconds?: number;

  /** ID of the existing active announcement (for 24-hour rule errors) */
  activeAnnouncementId?: string;
}

/**
 * Visibility option metadata for UI display
 */
export interface VisibilityOption {
  /** The visibility value */
  value: PostVisibility;

  /** Display label for the option */
  label: string;

  /** Description of what this visibility means */
  description: string;

  /** Icon name (can be customized per UI library) */
  icon?: string;

  /** Whether this option has posting restrictions */
  hasRestrictions: boolean;

  /** Restriction text to display (e.g., "1 per 24 hours") */
  restrictionText?: string;
}

/**
 * Pre-defined visibility options for UI
 */
export const VISIBILITY_OPTIONS: VisibilityOption[] = [
  {
    value: 'public',
    label: 'Public Announcement',
    description: 'Visible to everyone nearby for 24 hours',
    icon: 'globe',
    hasRestrictions: true,
    restrictionText: '1 per 24 hours',
  },
  {
    value: 'followers_only',
    label: 'Followers Only',
    description: 'Visible only to your followers',
    icon: 'users',
    hasRestrictions: false,
  },
];

/**
 * Posting status for UI state management
 */
export type PostingStatus =
  | 'idle'           // Not posting
  | 'checking'       // Checking if can post
  | 'recording'      // Recording video
  | 'uploading'      // Uploading video
  | 'posting'        // Creating post
  | 'success'        // Post created successfully
  | 'error';         // Error occurred

/**
 * Posting state for UI components
 */
export interface PostingState {
  /** Current posting status */
  status: PostingStatus;

  /** Selected visibility */
  visibility: PostVisibility | null;

  /** Current error if any */
  error: PostError | null;

  /** Error message */
  errorMessage: string | null;

  /** Time remaining for 24-hour rule errors */
  timeRemainingSeconds: number | null;

  /** ID of active announcement if blocked */
  activeAnnouncementId: string | null;

  /** Upload progress (0-100) */
  uploadProgress: number;
}

/**
 * Helper function to get initial posting state
 */
export function getInitialPostingState(): PostingState {
  return {
    status: 'idle',
    visibility: null,
    error: null,
    errorMessage: null,
    timeRemainingSeconds: null,
    activeAnnouncementId: null,
    uploadProgress: 0,
  };
}

/**
 * Helper function to check if a visibility option has restrictions
 */
export function hasPostingRestrictions(visibility: PostVisibility): boolean {
  return visibility === 'public';
}

/**
 * Helper function to get visibility option metadata
 */
export function getVisibilityOption(visibility: PostVisibility): VisibilityOption | undefined {
  return VISIBILITY_OPTIONS.find((opt) => opt.value === visibility);
}

/**
 * Type guard to check if post result is successful
 */
export function isPostSuccess(result: PostResult): result is Required<Pick<PostResult, 'success' | 'data' | 'message'>> {
  return result.success === true && result.data !== undefined;
}

/**
 * Type guard to check if post result is an error
 */
export function isPostError(result: PostResult): result is Required<Pick<PostResult, 'success' | 'error' | 'message'>> {
  return result.success === false && result.error !== undefined;
}

/**
 * Type guard to check if error is a 24-hour rule violation
 */
export function is24HourRuleError(result: PostResult): result is PostResult & {
  error: 'active_announcement_exists';
  timeRemainingSeconds: number;
  activeAnnouncementId: string;
} {
  return (
    result.error === 'active_announcement_exists' &&
    result.timeRemainingSeconds !== undefined &&
    result.activeAnnouncementId !== undefined
  );
}

/**
 * Format time remaining for display
 * @param seconds - Seconds remaining
 * @returns Human-readable time string
 */
export function formatPostTimeRemaining(seconds: number): string {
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
 * Get error message for display
 * @param error - Error type
 * @param timeRemainingSeconds - Optional time remaining
 * @returns User-friendly error message
 */
export function getPostErrorMessage(error: PostError, timeRemainingSeconds?: number): string {
  switch (error) {
    case 'active_announcement_exists':
      if (timeRemainingSeconds) {
        const timeLeft = formatPostTimeRemaining(timeRemainingSeconds);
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
 * Get success message based on visibility
 * @param visibility - Post visibility
 * @returns User-friendly success message
 */
export function getPostSuccessMessage(visibility: PostVisibility): string {
  switch (visibility) {
    case 'public':
      return 'Public announcement posted successfully! Visible to everyone nearby.';
    case 'followers_only':
      return 'Posted to followers successfully! Only your followers can see this.';
    default:
      return 'Posted successfully!';
  }
}
