/**
 * ============================================================================
 * ANNOUNCEMENT TYPE DEFINITIONS
 * ============================================================================
 * TypeScript type definitions for the announcements (explore posts/stories) system
 *
 * These types align with the database schema defined in:
 * supabase/migrations/20251026000000_create_announcements_system.sql
 * ============================================================================
 */

/**
 * Announcement visibility settings
 * - 'public': Visible to all users within radius
 * - 'followers_only': Only visible to users who follow the creator
 */
export type AnnouncementVisibility = 'public' | 'followers_only';

/**
 * Base Announcement type
 * Represents the core announcement data from the database
 */
export interface Announcement {
  id: string;
  user_id: string;
  video_url: string;
  thumbnail_url: string | null;
  visibility: AnnouncementVisibility;
  latitude: number;
  longitude: number;
  views_count: number;
  created_at: string;
  expires_at: string;
}

/**
 * Announcement with user information
 * Extended type that includes user profile data for display
 */
export interface AnnouncementWithUser extends Announcement {
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  distance_meters: number;
  has_viewed: boolean;
}

/**
 * Announcement with view status
 * Used for story ring display to show if current user has viewed
 */
export interface AnnouncementWithViewStatus extends Announcement {
  has_viewed: boolean;
}

/**
 * Input type for creating a new announcement
 * Required fields for announcement creation
 */
export interface CreateAnnouncementInput {
  video_url: string;
  thumbnail_url?: string;
  visibility: AnnouncementVisibility;
  latitude: number;
  longitude: number;
}

/**
 * Update announcement input
 * Fields that can be updated after creation
 */
export interface UpdateAnnouncementInput {
  visibility?: AnnouncementVisibility;
  thumbnail_url?: string;
}

/**
 * Announcement view record
 * Tracks when a user viewed an announcement
 */
export interface AnnouncementView {
  id: string;
  announcement_id: string;
  viewer_id: string;
  viewed_at: string;
}

/**
 * Announcement viewer with user info
 * Used for "Viewed by" list feature
 */
export interface AnnouncementViewer {
  user_id: string;
  username: string;
  avatar_url: string | null;
  viewed_at: string;
}

/**
 * Announcement statistics
 * Analytics data for an announcement
 */
export interface AnnouncementStats {
  announcement_id: string;
  views_count: number;
  unique_viewers: number;
  created_at: string;
  expires_at: string;
  time_remaining_minutes: number;
}

/**
 * User announcement summary
 * Aggregate data for a user's announcements
 */
export interface UserAnnouncementSummary {
  user_id: string;
  active_announcement_count: number;
  total_views: number;
  has_unviewed: boolean; // For story ring indicator
  latest_announcement_at: string | null;
}

/**
 * Announcement feed item
 * Rich type for displaying in feed with all necessary data
 */
export interface AnnouncementFeedItem {
  announcement: AnnouncementWithUser;
  can_view: boolean;
  is_expired: boolean;
  time_remaining: string; // Human-readable time remaining (e.g., "23h left")
}

/**
 * Announcement filter options
 * Options for filtering announcements in queries
 */
export interface AnnouncementFilters {
  visibility?: AnnouncementVisibility;
  radius_miles?: number;
  only_unviewed?: boolean;
  only_following?: boolean;
}

/**
 * Announcement location data
 * Geographic information for announcements
 */
export interface AnnouncementLocation {
  latitude: number;
  longitude: number;
  distance_meters: number;
  distance_miles: number;
}

/**
 * Announcement error types
 * Common errors that can occur
 */
export type AnnouncementError =
  | 'not_found'
  | 'expired'
  | 'unauthorized'
  | 'invalid_location'
  | 'network_error'
  | 'storage_error'
  | 'active_announcement_exists'
  | 'validation_error';

/**
 * Announcement result wrapper
 * Standard result type for API calls
 */
export interface AnnouncementResult<T> {
  success: boolean;
  data?: T;
  error?: AnnouncementError;
  message?: string;
  timeRemainingSeconds?: number; // For 'active_announcement_exists' errors
  activeAnnouncementId?: string; // ID of the existing active announcement
}

/**
 * Story ring data
 * Data needed to render story rings around avatars
 */
export interface StoryRingData {
  user_id: string;
  username: string;
  avatar_url: string | null;
  has_active_announcements: boolean;
  all_viewed: boolean;
  announcement_count: number;
  latest_announcement_at: string | null;
}

/**
 * Announcement upload progress
 * Track video upload progress when creating announcement
 */
export interface AnnouncementUploadProgress {
  stage: 'uploading_video' | 'generating_thumbnail' | 'creating_announcement' | 'complete';
  progress: number; // 0-100
  announcement_id?: string;
}

/**
 * Announcement notification payload
 * Data for push notifications about new announcements
 */
export interface AnnouncementNotification {
  type: 'new_announcement';
  announcement_id: string;
  user_id: string;
  username: string;
  user_avatar_url: string | null;
  thumbnail_url: string | null;
  distance_meters: number;
}

/**
 * Announcement cache entry
 * Structure for caching announcements in local storage
 */
export interface AnnouncementCacheEntry {
  data: AnnouncementWithUser[];
  timestamp: number;
  location: {
    latitude: number;
    longitude: number;
  };
}

/**
 * Type guard to check if announcement is expired
 */
export function isAnnouncementExpired(announcement: Announcement): boolean {
  return new Date(announcement.expires_at) <= new Date();
}

/**
 * Type guard to check if announcement is from current user
 */
export function isOwnAnnouncement(announcement: Announcement, userId: string): boolean {
  return announcement.user_id === userId;
}

/**
 * Calculate time remaining for announcement
 */
export function getTimeRemaining(announcement: Announcement): {
  hours: number;
  minutes: number;
  seconds: number;
  totalSeconds: number;
  isExpired: boolean;
} {
  const now = new Date();
  const expiresAt = new Date(announcement.expires_at);
  const totalSeconds = Math.max(0, Math.floor((expiresAt.getTime() - now.getTime()) / 1000));

  return {
    hours: Math.floor(totalSeconds / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalSeconds,
    isExpired: totalSeconds === 0,
  };
}

/**
 * Format time remaining as human-readable string
 */
export function formatTimeRemaining(announcement: Announcement): string {
  const { hours, minutes, isExpired } = getTimeRemaining(announcement);

  if (isExpired) {
    return 'Expired';
  }

  if (hours >= 1) {
    return `${hours}h ${minutes}m left`;
  }

  if (minutes >= 1) {
    return `${minutes}m left`;
  }

  return 'Less than 1m left';
}

/**
 * Convert meters to miles
 */
export function metersToMiles(meters: number): number {
  return meters * 0.000621371;
}

/**
 * Convert miles to meters
 */
export function milesToMeters(miles: number): number {
  return miles * 1609.34;
}

/**
 * Format distance for display
 */
export function formatDistance(meters: number): string {
  const miles = metersToMiles(meters);

  if (miles < 0.1) {
    const feet = Math.round(meters * 3.28084);
    return `${feet}ft away`;
  }

  if (miles < 1) {
    return `${miles.toFixed(1)}mi away`;
  }

  return `${Math.round(miles)}mi away`;
}
