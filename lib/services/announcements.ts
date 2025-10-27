import { supabase } from '../supabase';
import { logger } from '../utils/logger';
import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAllBlockedUserIds } from './blocks';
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
 * Get nearby announcements (public blips) within 20 miles (~32,000 meters)
 * Mix of followed users and public users
 */
export async function getNearbyAnnouncements(
  latitude: number,
  longitude: number,
  limit: number = 20,
  offset: number = 0
): Promise<Announcement[]> {
  try {
    logger.log('🔍 [getNearbyAnnouncements] Fetching announcements:', { latitude, longitude, limit, offset });

    const userToken = await getAccessToken();
    const anonKey = Constants.expoConfig?.extra?.supabaseAnonKey || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
    const supabaseUrl = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL || '';

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();

    // Fetch public blips with user data (within 20 miles = ~32000 meters)
    const now = new Date().toISOString();
    const url = `${supabaseUrl}/rest/v1/blips?select=id,user_id,video_url,thumbnail_url,latitude,longitude,created_at,views_count,visibility&visibility=eq.public&or=(scheduled_at.is.null,scheduled_at.lte.${now})&order=created_at.desc&limit=${limit}&offset=${offset}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        'apikey': anonKey,
        'Authorization': `Bearer ${userToken || anonKey}`,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`);
    }

    let blips: any[] = await response.json();
    logger.log('✅ [getNearbyAnnouncements] Query returned blips:', blips.length);

    // Get blocked user IDs
    let blockedUserIds: Set<string> = new Set();
    if (user) {
      try {
        blockedUserIds = await getAllBlockedUserIds();
        logger.log('✅ [getNearbyAnnouncements] Blocked users:', blockedUserIds.size);
      } catch (error) {
        logger.error('Error fetching blocked users:', error);
      }
    }

    // Filter out blocked users and own blips
    blips = blips.filter(blip => !blockedUserIds.has(blip.user_id) && (!user || blip.user_id !== user.id));

    // Calculate distances and filter by 20 miles
    const radiusMeters = 32000; // ~20 miles
    blips = blips.map(blip => ({
      ...blip,
      distance_meters: calculateDistance(latitude, longitude, blip.latitude, blip.longitude),
    })).filter(blip => blip.distance_meters <= radiusMeters);

    logger.log('✅ [getNearbyAnnouncements] After distance filter:', blips.length, 'blips');

    if (blips.length === 0) {
      return [];
    }

    // Fetch user data for all blips
    const uniqueUserIds = [...new Set(blips.map(b => b.user_id))];
    const userMap = new Map<string, any>();

    if (uniqueUserIds.length > 0) {
      try {
        const userIdsFilter = uniqueUserIds.map(id => `id.eq.${id}`).join(',');
        const usersUrl = `${supabaseUrl}/rest/v1/users?select=id,username,display_name,avatar_url,is_verified,is_private&or=(${userIdsFilter})`;

        const usersResponse = await fetch(usersUrl, {
          method: 'GET',
          headers: {
            'apikey': anonKey,
            'Authorization': `Bearer ${userToken || anonKey}`,
            'Content-Type': 'application/json',
          },
        });

        if (usersResponse.ok) {
          const usersData = await usersResponse.json();
          usersData.forEach((u: any) => {
            userMap.set(u.id, u);
          });
          logger.log('✅ [getNearbyAnnouncements] Fetched user data for', userMap.size, 'users');
        }
      } catch (error) {
        logger.error('Error fetching user data:', error);
      }
    }

    // Get liked blips for current user
    const likedBlipIds = new Set<string>();
    if (user) {
      try {
        const blipIdsFilter = blips.map(b => `blip_id.eq.${b.id}`).join(',');
        const likesUrl = `${supabaseUrl}/rest/v1/blip_likes?select=blip_id&user_id=eq.${user.id}&or=(${blipIdsFilter})`;

        const likesResponse = await fetch(likesUrl, {
          method: 'GET',
          headers: {
            'apikey': anonKey,
            'Authorization': `Bearer ${userToken || anonKey}`,
            'Content-Type': 'application/json',
          },
        });

        if (likesResponse.ok) {
          const likesData = await likesResponse.json();
          likesData.forEach((like: any) => likedBlipIds.add(like.blip_id));
        }
      } catch (error) {
        logger.error('Error fetching likes:', error);
      }
    }

    // Get following status for current user
    const followingIds = new Set<string>();
    if (user) {
      try {
        const followsUrl = `${supabaseUrl}/rest/v1/follows?select=following_id&follower_id=eq.${user.id}`;

        const followsResponse = await fetch(followsUrl, {
          method: 'GET',
          headers: {
            'apikey': anonKey,
            'Authorization': `Bearer ${userToken || anonKey}`,
            'Content-Type': 'application/json',
          },
        });

        if (followsResponse.ok) {
          const followsData = await followsResponse.json();
          followsData.forEach((follow: any) => followingIds.add(follow.following_id));
        }
      } catch (error) {
        logger.error('Error fetching follows:', error);
      }
    }

    // Transform to Announcement format
    const announcements: Announcement[] = blips
      .map(blip => {
        const userData = userMap.get(blip.user_id);
        if (!userData) return null;

        return {
          id: blip.id,
          user_id: blip.user_id,
          video_url: blip.video_url,
          thumbnail_url: blip.thumbnail_url,
          latitude: blip.latitude,
          longitude: blip.longitude,
          created_at: blip.created_at,
          views_count: blip.views_count,
          distance_meters: blip.distance_meters,
          user: userData,
          is_liked: likedBlipIds.has(blip.id),
          is_following: followingIds.has(blip.user_id),
        };
      })
      .filter((a): a is Announcement => a !== null);

    logger.log('✅ [getNearbyAnnouncements] Returning', announcements.length, 'announcements');
    return announcements;
  } catch (error) {
    logger.error('❌ Error in getNearbyAnnouncements:', error);
    return [];
  }
}

/**
 * Toggle like on an announcement (blip)
 */
export async function toggleAnnouncementLike(announcementId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if user already liked this announcement
    const { data: existingLike } = await supabase
      .from('blip_likes')
      .select('id')
      .eq('blip_id', announcementId)
      .eq('user_id', user.id)
      .single();

    if (existingLike) {
      // Unlike
      const { error: deleteError } = await supabase
        .from('blip_likes')
        .delete()
        .eq('blip_id', announcementId)
        .eq('user_id', user.id);

      if (deleteError) {
        logger.error('Error deleting like:', deleteError);
        throw deleteError;
      }

      return false; // Not liked
    } else {
      // Like
      const { error: insertError } = await supabase
        .from('blip_likes')
        .insert([
          {
            blip_id: announcementId,
            user_id: user.id,
          },
        ]);

      if (insertError) {
        logger.error('Error inserting like:', insertError);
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
 * Report an announcement (blip)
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
      .from('blip_reports')
      .insert([
        {
          blip_id: announcementId,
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
      .from('follows')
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
      .from('follows')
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
 */
export async function getUserActiveAnnouncements(userId: string): Promise<any[]> {
  try {
    const { data: { user: currentUser } } = await supabase.auth.getUser();

    // Get announcements from the 'blips' table that are less than 24 hours old
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    const { data: announcements, error } = await supabase
      .from('blips')
      .select('id, user_id, video_url, thumbnail_url, created_at, views_count, latitude, longitude, visibility')
      .eq('user_id', userId)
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
 * @param userId - The user ID to check for active announcements
 * @returns The active announcement or null
 */
export async function getUserActiveAnnouncement(userId: string): Promise<BaseAnnouncement | null> {
  try {
    logger.log('[getUserActiveAnnouncement] Checking for active announcement for user:', userId);

    // Calculate 24 hours ago
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

    // Query for active announcements (public blips created within 24 hours)
    const { data: announcements, error } = await supabase
      .from('blips')
      .select('id, user_id, video_url, thumbnail_url, latitude, longitude, visibility, views_count, created_at')
      .eq('user_id', userId)
      .eq('visibility', 'public')
      .gte('created_at', twentyFourHoursAgo)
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

    // Create the announcement (as a public blip)
    const { data: announcement, error } = await supabase
      .from('blips')
      .insert([
        {
          user_id: user.id,
          video_url: input.video_url,
          thumbnail_url: input.thumbnail_url || null,
          latitude: input.latitude,
          longitude: input.longitude,
          visibility: 'public', // Announcements are always public
          views_count: 0,
        },
      ])
      .select('id, user_id, video_url, thumbnail_url, latitude, longitude, visibility, views_count, created_at')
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

    // Calculate expires_at
    const createdAt = new Date(announcement.created_at);
    const expiresAt = new Date(createdAt.getTime() + 24 * 60 * 60 * 1000);

    const result: BaseAnnouncement = {
      ...announcement,
      expires_at: expiresAt.toISOString(),
    };

    logger.log('[createAnnouncement] Successfully created announcement:', result.id);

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
