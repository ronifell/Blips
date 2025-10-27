import { supabase } from '../supabase';
import { logger } from '../utils/logger';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAllBlockedUserIds } from './blocks';
import { sendAnnouncementNotification } from './notifications';
import {
  Announcement as BaseAnnouncement,
  AnnouncementResult,
  CreateAnnouncementInput,
  getTimeRemaining,
} from '../../types/announcement';

// Extended announcement type with additional UI fields
export interface Announcement extends BaseAnnouncement {
  distance_meters: number;
  user: {
    id: string;
    username: string;
    display_name: string | null;
    avatar_url: string | null;
    is_verified: boolean;
    is_private: boolean;
  };
  is_liked: boolean;
  is_following: boolean;
}

/**
 * Get access token from AsyncStorage
 */
async function getAccessToken(): Promise<string> {
  try {
    const supabaseUrl = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL || '';
    const projectRef = supabaseUrl.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1];
    if (!projectRef) return '';

    const storageKey = `sb-${projectRef}-auth-token`;
    const sessionData = await AsyncStorage.getItem(storageKey);
    if (!sessionData) return '';

    const session = JSON.parse(sessionData);
    return session?.access_token || '';
  } catch (error) {
    logger.error('Error getting access token:', error);
    return '';
  }
}

/**
 * Calculate distance between two coordinates using Haversine formula
 */
function calculateDistance(lat1: number, lon1: number, lat2: number, lon2: number): number {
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
}

/**
 * Get nearby announcements within 20 miles (~32,000 meters)
 * Uses the announcements table (NOT blips table)
 * Announcements are 24-hour stories created via "Post Announcement" button
 *
 * SECURITY: Only returns ANNOUNCEMENTS (not regular blips)
 * - Queries 'announcements' table, NOT 'blips' table
 * - Filtered by database function for visibility, distance, and blocks
 */
export async function getNearbyAnnouncements(
  latitude: number,
  longitude: number,
  limit: number = 20,
  offset: number = 0
): Promise<Announcement[]> {
  try {
    logger.log('🔍 [getNearbyAnnouncements] Fetching announcements from announcements table:', { latitude, longitude, limit, offset });

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();

    // Use the database function that properly filters announcements
    // This function handles:
    // - Distance filtering (20 miles = 32186 meters)
    // - Expiration filtering (only non-expired announcements)
    // - Visibility filtering (public + followers_only if following)
    // - Blocked users filtering
    const { data: announcements, error } = await supabase
      .rpc('get_announcements_near_location', {
        user_lat: latitude,
        user_lng: longitude,
        radius_meters: 32186, // 20 miles
        requesting_user_id: user?.id || null
      });

    if (error) {
      logger.error('❌ [getNearbyAnnouncements] RPC error:', error);
      throw error;
    }

    if (!announcements || announcements.length === 0) {
      logger.log('✅ [getNearbyAnnouncements] No announcements found');
      return [];
    }

    logger.log(`✅ [getNearbyAnnouncements] Found ${announcements.length} announcements`);

    // Get liked announcements for current user
    const likedAnnouncementIds = new Set<string>();
    if (user) {
      try {
        const { data: likes } = await supabase
          .from('announcement_likes')
          .select('announcement_id')
          .eq('user_id', user.id)
          .in('announcement_id', announcements.map((a: any) => a.id));

        if (likes) {
          likes.forEach((like: any) => likedAnnouncementIds.add(like.announcement_id));
        }
      } catch (error) {
        logger.error('Error fetching announcement likes:', error);
      }
    }

    // Get following status for current user
    const followingIds = new Set<string>();
    if (user) {
      try {
        const { data: follows } = await supabase
          .from('followers')
          .select('following_id')
          .eq('follower_id', user.id);

        if (follows) {
          follows.forEach((follow: any) => followingIds.add(follow.following_id));
          logger.log(`✅ [getNearbyAnnouncements] Following ${follows.length} users`);
        }
      } catch (error) {
        logger.error('Error fetching follows:', error);
      }
    }

    // Transform to Announcement format
    // The database function already returns user data joined
    const result: Announcement[] = announcements
      .map((announcement: any) => {
        return {
          id: announcement.id,
          user_id: announcement.user_id,
          video_url: announcement.video_url,
          thumbnail_url: announcement.thumbnail_url,
          latitude: 0, // Not needed for announcements display
          longitude: 0, // Not needed for announcements display
          created_at: announcement.created_at,
          views_count: announcement.views_count,
          distance_meters: announcement.distance_meters,
          user: {
            id: announcement.user_id,
            username: announcement.username,
            display_name: announcement.display_name,
            avatar_url: announcement.avatar_url,
            is_verified: announcement.is_verified,
            is_private: false, // Announcements are always from non-private users
          },
          is_liked: likedAnnouncementIds.has(announcement.id),
          is_following: followingIds.has(announcement.user_id),
        };
      })
      .slice(offset, offset + limit); // Apply pagination

    logger.log(`✅ [getNearbyAnnouncements] Returning ${result.length} announcements`);
    return result;
  } catch (error) {
    logger.error('❌ Error in getNearbyAnnouncements:', error);
    return [];
  }
}

/**
 * Toggle like on an announcement
 * Uses announcement_likes table (NOT blip_likes)
 */
export async function toggleAnnouncementLike(announcementId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if user already liked this announcement
    const { data: existingLike } = await supabase
      .from('announcement_likes')
      .select('id')
      .eq('announcement_id', announcementId)
      .eq('user_id', user.id)
      .single();

    if (existingLike) {
      // Unlike
      const { error: deleteError } = await supabase
        .from('announcement_likes')
        .delete()
        .eq('announcement_id', announcementId)
        .eq('user_id', user.id);

      if (deleteError) {
        logger.error('Error deleting announcement like:', deleteError);
        throw deleteError;
      }

      return false; // Not liked
    } else {
      // Like
      const { error: insertError } = await supabase
        .from('announcement_likes')
        .insert([
          {
            announcement_id: announcementId,
            user_id: user.id,
          },
        ]);

      if (insertError) {
        logger.error('Error inserting announcement like:', insertError);
        throw insertError;
      }

      return true; // Liked
    }
  } catch (error) {
    logger.error('Error toggling announcement like:', error);
    throw error;
  }
}

/**
 * Report an announcement
 * Uses announcement_reports table (NOT blip_reports)
 */
export async function reportAnnouncement(
  announcementId: string,
  reason: string,
  description?: string
): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('announcement_reports')
      .insert([
        {
          announcement_id: announcementId,
          reporter_id: user.id,
          reason,
          description: description || null,
        },
      ]);

    if (error) {
      logger.error('Error reporting announcement:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in reportAnnouncement:', error);
    throw error;
  }
}

/**
 * Follow a user
 */
export async function followUser(userId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if already following
    const { data: existingFollow } = await supabase
      .from('followers')
      .select('id')
      .eq('follower_id', user.id)
      .eq('following_id', userId)
      .single();

    if (existingFollow) {
      // Already following, do nothing
      return true;
    }

    // Follow
    const { error } = await supabase
      .from('followers')
      .insert([
        {
          follower_id: user.id,
          following_id: userId,
        },
      ]);

    if (error) {
      logger.error('Error following user:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in followUser:', error);
    throw error;
  }
}

/**
 * Unfollow a user
 */
export async function unfollowUser(userId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('follows')
      .delete()
      .eq('follower_id', user.id)
      .eq('following_id', userId);

    if (error) {
      logger.error('Error unfollowing user:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in unfollowUser:', error);
    throw error;
  }
}

/**
 * Get user's active announcements (for story ring display)
 * Returns announcements created within last 24 hours with view status
 *
 * SECURITY: Only returns PUBLIC announcements - NEVER private or personalized blips
 */
export async function getUserActiveAnnouncements(userId: string): Promise<any[]> {
  try {
    const { data: { user: currentUser } } = await supabase.auth.getUser();

    // Get announcements from the 'blips' table that are less than 24 hours old
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // CRITICAL SECURITY FIX: Only fetch PUBLIC blips for announcements
    // - Filter by user_id (specific user's content only)
    // - Filter by visibility = 'public' (NEVER show private blips)
    // - Filter by is_personalized = false (NEVER show personalized blips)
    // - Filter by time (within last 24 hours)
    const { data: announcements, error } = await supabase
      .from('blips')
      .select('id, user_id, video_url, thumbnail_url, created_at, views_count, latitude, longitude, visibility, is_personalized')
      .eq('user_id', userId)
      .eq('visibility', 'public')
      .eq('is_personalized', false)
      .gte('created_at', twentyFourHoursAgo)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching user active announcements:', error);
      return [];
    }

    if (!announcements || announcements.length === 0) {
      return [];
    }

    // If no current user, return announcements without view status
    if (!currentUser) {
      return announcements.map(a => ({ ...a, has_viewed: false }));
    }

    // Check which announcements the current user has viewed
    const announcementIds = announcements.map(a => a.id);
    const { data: views } = await supabase
      .from('blip_views')
      .select('blip_id')
      .eq('viewer_id', currentUser.id)
      .in('blip_id', announcementIds);

    const viewedIds = new Set(views?.map(v => v.blip_id) || []);

    return announcements.map(announcement => ({
      ...announcement,
      has_viewed: viewedIds.has(announcement.id),
    }));
  } catch (error) {
    logger.error('Error in getUserActiveAnnouncements:', error);
    return [];
  }
}

/**
 * Check if current user has viewed a specific announcement
 */
export async function hasViewedAnnouncement(announcementId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return false;
    }

    const { data, error } = await supabase
      .from('blip_views')
      .select('id')
      .eq('blip_id', announcementId)
      .eq('viewer_id', user.id)
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 = no rows returned
      logger.error('Error checking if announcement viewed:', error);
      return false;
    }

    return !!data;
  } catch (error) {
    logger.error('Error in hasViewedAnnouncement:', error);
    return false;
  }
}

/**
 * Mark an announcement as viewed by the current user
 */
export async function markAnnouncementAsViewed(announcementId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Insert view record (unique constraint prevents duplicates)
    const { error } = await supabase
      .from('blip_views')
      .insert([
        {
          blip_id: announcementId,
          viewer_id: user.id,
        },
      ]);

    // Ignore duplicate key errors (already viewed)
    if (error && error.code !== '23505') { // 23505 = unique violation
      logger.error('Error marking announcement as viewed:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in markAnnouncementAsViewed:', error);
    throw error;
  }
}

/**
 * Delete an announcement (blip) - only owner can delete
 */
export async function deleteAnnouncement(announcementId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Verify ownership before deleting
    const { data: blip } = await supabase
      .from('blips')
      .select('user_id')
      .eq('id', announcementId)
      .single();

    if (!blip) {
      throw new Error('Announcement not found');
    }

    if (blip.user_id !== user.id) {
      throw new Error('Not authorized to delete this announcement');
    }

    // Delete the announcement
    const { error } = await supabase
      .from('blips')
      .delete()
      .eq('id', announcementId);

    if (error) {
      logger.error('Error deleting announcement:', error);
      throw error;
    }

    logger.log('✅ Announcement deleted successfully:', announcementId);
    return true;
  } catch (error) {
    logger.error('Error in deleteAnnouncement:', error);
    throw error;
  }
}

/**
 * Get user's active announcement (within last 24 hours)
 * Returns the most recent active announcement for the user, or null if none exists
 *
 * SECURITY: Only returns PUBLIC announcements - NEVER private or personalized blips
 *
 * @param userId - The user ID to check for active announcements
 * @returns The active announcement or null
 */
export async function getUserActiveAnnouncement(userId: string): Promise<BaseAnnouncement | null> {
  try {
    logger.log('[getUserActiveAnnouncement] Checking for active announcement for user:', userId);

    // Check if user has an active announcement (not yet expired)
    // - Filter by user_id (specific user's content only)
    // - Filter by expires_at (only announcements that haven't expired)
    const { data: announcements, error } = await supabase
      .from('announcements')
      .select('id, user_id, video_url, thumbnail_url, latitude, longitude, visibility, views_count, created_at, expires_at')
      .eq('user_id', userId)
      .gte('expires_at', new Date().toISOString())
      .order('created_at', { ascending: false })
      .limit(1);

    if (error) {
      logger.error('[getUserActiveAnnouncement] Error fetching active announcement:', error);
      throw error;
    }

    if (!announcements || announcements.length === 0) {
      logger.log('[getUserActiveAnnouncement] No active announcement found');
      return null;
    }

    const announcement = announcements[0];

    // Calculate expires_at (24 hours from created_at)
    const createdAt = new Date(announcement.created_at);
    const expiresAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);

    const result: BaseAnnouncement = {
      ...announcement,
      expires_at: expiresAt.toISOString(),
    };

    logger.log('[getUserActiveAnnouncement] Found active announcement:', result.id);
    return result;
  } catch (error) {
    logger.error('[getUserActiveAnnouncement] Error:', error);
    throw error;
  }
}

/**
 * Check if a user can post a new announcement
 * A user can only have ONE active announcement within a 24-hour period
 *
 * @param userId - The user ID to check
 * @returns Result indicating whether user can post, with details if they cannot
 */
export async function canUserPostAnnouncement(
  userId: string
): Promise<AnnouncementResult<boolean>> {
  try {
    logger.log('[canUserPostAnnouncement] Checking if user can post announcement:', userId);

    const activeAnnouncement = await getUserActiveAnnouncement(userId);

    if (!activeAnnouncement) {
      // No active announcement, user can post
      return {
        success: true,
        data: true,
        message: 'User can post a new announcement',
      };
    }

    // User has an active announcement, calculate time remaining
    const timeRemaining = getTimeRemaining(activeAnnouncement);

    if (timeRemaining.isExpired) {
      // Announcement is expired, user can post
      logger.log('[canUserPostAnnouncement] Active announcement is expired, user can post');
      return {
        success: true,
        data: true,
        message: 'User can post a new announcement',
      };
    }

    // User has an active announcement that hasn't expired
    const hoursRemaining = Math.floor(timeRemaining.totalSeconds / 3600);
    const minutesRemaining = Math.floor((timeRemaining.totalSeconds % 3600) / 60);

    let timeMessage: string;
    if (hoursRemaining > 0) {
      timeMessage = `${hoursRemaining}h ${minutesRemaining}m`;
    } else if (minutesRemaining > 0) {
      timeMessage = `${minutesRemaining}m`;
    } else {
      timeMessage = 'less than 1m';
    }

    logger.log('[canUserPostAnnouncement] User has active announcement, cannot post. Time remaining:', timeMessage);

    return {
      success: false,
      data: false,
      error: 'active_announcement_exists',
      message: `You already have an active announcement. Please wait ${timeMessage} or delete your current announcement to post a new one.`,
      timeRemainingSeconds: timeRemaining.totalSeconds,
      activeAnnouncementId: activeAnnouncement.id,
    };
  } catch (error) {
    logger.error('[canUserPostAnnouncement] Error:', error);
    return {
      success: false,
      data: false,
      error: 'network_error',
      message: 'Failed to check announcement status. Please try again.',
    };
  }
}

/**
 * Create a new announcement (public blip)
 * Enforces the 24-hour rule: users can only have ONE active announcement at a time
 *
 * @param input - The announcement creation data
 * @returns Result with the created announcement or error details
 */
export async function createAnnouncement(
  input: CreateAnnouncementInput
): Promise<AnnouncementResult<BaseAnnouncement>> {
  try {
    logger.log('[createAnnouncement] Creating new announcement:', input);

    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return {
        success: false,
        error: 'unauthorized',
        message: 'User not authenticated',
      };
    }

    // CRITICAL: Check if user can post a new announcement (24-hour rule)
    const canPostResult = await canUserPostAnnouncement(user.id);

    if (!canPostResult.success) {
      logger.warn('[createAnnouncement] User cannot post announcement:', canPostResult.message);
      return {
        success: false,
        error: canPostResult.error,
        message: canPostResult.message,
        timeRemainingSeconds: canPostResult.timeRemainingSeconds,
        activeAnnouncementId: canPostResult.activeAnnouncementId,
      };
    }

    // Validate input
    if (!input.video_url) {
      return {
        success: false,
        error: 'validation_error',
        message: 'Video URL is required',
      };
    }

    if (!input.latitude || !input.longitude) {
      return {
        success: false,
        error: 'invalid_location',
        message: 'Location coordinates are required',
      };
    }

    // Create the announcement in the announcements table
    const { data: announcement, error } = await supabase
      .from('announcements')
      .insert([
        {
          user_id: user.id,
          video_url: input.video_url,
          thumbnail_url: input.thumbnail_url || null,
          latitude: input.latitude,
          longitude: input.longitude,
          visibility: input.visibility, // 'public' or 'followers_only'
          views_count: 0,
        },
      ])
      .select('id, user_id, video_url, thumbnail_url, latitude, longitude, visibility, views_count, created_at, expires_at')
      .single();

    if (error) {
      logger.error('[createAnnouncement] Error creating announcement:', error);
      return {
        success: false,
        error: 'network_error',
        message: 'Failed to create announcement. Please try again.',
      };
    }

    if (!announcement) {
      return {
        success: false,
        error: 'network_error',
        message: 'Failed to create announcement. No data returned.',
      };
    }

    // expires_at is automatically set by database (NOW() + 24 hours)
    const result: BaseAnnouncement = announcement as BaseAnnouncement;

    logger.log('[createAnnouncement] Successfully created announcement:', result.id);

    // Send notifications to followers within 20 miles (async, don't wait)
    // Get user's username for notification
    try {
      const { data: userData } = await supabase
        .from('users')
        .select('username')
        .eq('id', user.id)
        .single();

      if (userData?.username) {
        // Send notifications asynchronously (don't block announcement creation)
        sendAnnouncementNotification(
          user.id,
          userData.username,
          result.id,
          input.latitude,
          input.longitude
        ).catch(error => {
          logger.error('[createAnnouncement] Error sending notifications:', error);
        });
      }
    } catch (notifError) {
      logger.error('[createAnnouncement] Error fetching user data for notifications:', notifError);
      // Don't fail announcement creation if notification fails
    }

    return {
      success: true,
      data: result,
      message: 'Announcement created successfully',
    };
  } catch (error) {
    logger.error('[createAnnouncement] Error:', error);
    return {
      success: false,
      error: 'network_error',
      message: 'An unexpected error occurred. Please try again.',
    };
  }
}
