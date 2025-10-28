import { supabase } from '../supabase';
import { Blip, BlipWithDistance, CreateBlipInput, UpdateBlipInput, SavedBlip } from '../types/database';
import { sendBlipLikeNotification, notifyNearbyFriendsOfNewBlip } from './notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { logger } from '../utils/logger';
import { getAllBlockedUserIds } from './blocks';
import { withRetry } from '../utils/retry';
import { cache } from '../utils/cache';

/**
 * Create a new blip in the database
 */
export async function createBlip(input: CreateBlipInput): Promise<Blip | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Wrap database insert with retry logic for network resilience
    const { data, error } = await withRetry(
      async () => {
        const result = await supabase
          .from('blips')
          .insert([
            {
              user_id: user.id,
              video_url: input.video_url,
              latitude: input.latitude,
              longitude: input.longitude,
              title: input.title || null,
              description: input.description || null,
              duration: input.duration || null,
              thumbnail_url: input.thumbnail_url || null,
              visibility: input.visibility || 'public',
              scheduled_at: input.scheduled_at || null,
              delete_at: input.delete_at || null,
              is_scheduled: input.is_scheduled || false,
              category_id: input.category_id || null,
              allow_video_replies: input.allow_video_replies !== undefined ? input.allow_video_replies : true,
              is_personalized: input.is_personalized || false,
            },
          ])
          .select()
          .single();

        if (result.error) throw result.error;
        return result;
      },
      { maxRetries: 3 }
    );

    if (error) {
      logger.error('Error creating blip:', error);
      throw error;
    }

    // CRITICAL FIX: Insert recipients into blip_recipients table for personalized blips
    // This ensures privacy filtering works correctly for personalized blips
    if (data && input.is_personalized && input.recipient_ids && input.recipient_ids.length > 0) {
      try {
        const recipientRecords = input.recipient_ids.map(recipientId => ({
          blip_id: data.id,
          recipient_id: recipientId,
        }));

        const { error: recipientError } = await supabase
          .from('blip_recipients')
          .insert(recipientRecords);

        if (recipientError) {
          logger.error('Error inserting blip recipients:', recipientError);
          // Don't throw - we want the blip to still be created even if recipient insertion fails
          // But log this as critical since it's a privacy issue
          logger.error('CRITICAL: Personalized blip created without recipients in blip_recipients table!');
        } else {
          logger.log(`Successfully inserted ${recipientRecords.length} recipients for personalized blip ${data.id}`);
        }
      } catch (recipientInsertError) {
        logger.error('Error in recipient insertion:', recipientInsertError);
      }
    }

    // Notify nearby friends about the new blip
    // ONLY for immediate blips, NOT for scheduled blips (they get notified when activated)
    // ALSO skip personalized blips - they get their own targeted notifications in record.tsx
    try {
      const { data: userData } = await supabase
        .from('users')
        .select('username')
        .eq('id', user.id)
        .single();

      if (userData && data && !input.is_scheduled && !input.is_personalized) {
        await notifyNearbyFriendsOfNewBlip(
          user.id,
          userData.username,
          data.id,
          input.latitude,
          input.longitude
        );
      }
    } catch (notifError) {
      logger.error('Error sending nearby friend notifications:', notifError);
      // Don't fail blip creation if notification fails
    }

    return data;
  } catch (error) {
    logger.error('Error in createBlip:', error);
    throw error;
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
 * Get nearby blips within a radius (default 10000 meters / ~6 miles to show all nearby blips)
 * WORKAROUND: Uses direct HTTP fetch to PostgREST API instead of Supabase client RPC
 *
 * Private Profile Logic:
 * - Private profiles: General category blips are always public on map
 * - Private profiles: Non-General category blips are friends-only
 * - Public profiles: All categories visible to everyone
 */
export async function getNearbyBlips(
  latitude: number,
  longitude: number,
  radiusMeters: number = 10000
): Promise<BlipWithDistance[]> {
  try {
    logger.log('🔍 [getNearbyBlips] Fetching nearby blips:', { latitude, longitude, radiusMeters });

    // PERFORMANCE OPTIMIZATION: Check cache first
    // Round coordinates to ~1km precision for cache key (0.01 degrees ≈ 1.1km)
    const cacheKey = `nearby_blips_${Math.round(latitude * 100)}_${Math.round(longitude * 100)}_${radiusMeters}`;
    const cachedBlips = cache.get<BlipWithDistance[]>(cacheKey);
    if (cachedBlips) {
      logger.log('✅ [getNearbyBlips] Using cached blips:', cachedBlips.length);
      return cachedBlips;
    }

    // Get auth token and API key
    const userToken = await getAccessToken();
    const anonKey = Constants.expoConfig?.extra?.supabaseAnonKey || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
    const supabaseUrl = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL || '';

    logger.log('[getNearbyBlips] Using auth token:', userToken ? `${userToken.substring(0, 20)}...` : 'NONE');

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();

    // PERFORMANCE OPTIMIZATION: Parallelize all HTTP requests for much faster loading
    // Instead of sequential (5-8 seconds), run in parallel (~2-3 seconds)
    const now = new Date().toISOString();

    // Prepare fetch functions for parallel execution
    const fetchBlipsData = async () => {
      const url = `${supabaseUrl}/rest/v1/blips?select=id,user_id,latitude,longitude,created_at,views_count,visibility,category_id,is_public,scheduled_at,video_url,thumbnail_url,is_personalized,category:categories(name)&or=(scheduled_at.is.null,scheduled_at.lte.${now})&order=created_at.desc&limit=200`;
      const response = await fetch(url, {
        method: 'GET',
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${userToken || anonKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      return response.json();
    };

    // PERFORMANCE OPTIMIZATION: Cache friends list (changes infrequently)
    const fetchFriendsData = async () => {
      if (!user) return [];
      const friendsCacheKey = `friends_${user.id}`;
      const cachedFriends = cache.get<any[]>(friendsCacheKey);
      if (cachedFriends) {
        logger.log('[getNearbyBlips] Using cached friends');
        return cachedFriends;
      }

      const friendsUrl = `${supabaseUrl}/rest/v1/friend_requests?select=sender_id,receiver_id&status=eq.accepted&or=(sender_id.eq.${user.id},receiver_id.eq.${user.id})`;
      const response = await fetch(friendsUrl, {
        method: 'GET',
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${userToken || anonKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (!response.ok) return [];
      const friendRequests = await response.json();
      cache.set(friendsCacheKey, friendRequests, 30 * 60 * 1000); // Cache for 30 minutes
      return friendRequests;
    };

    // PERFORMANCE OPTIMIZATION: Cache blocked users (changes infrequently)
    const fetchBlockedData = async () => {
      if (!user) return new Set<string>();
      const blockedCacheKey = `blocked_${user.id}`;
      const cachedBlocked = cache.get<Set<string>>(blockedCacheKey);
      if (cachedBlocked) {
        logger.log('[getNearbyBlips] Using cached blocked users');
        return cachedBlocked;
      }

      const blocked = await getAllBlockedUserIds();
      cache.set(blockedCacheKey, blocked, 30 * 60 * 1000); // Cache for 30 minutes
      return blocked;
    };

    const fetchPersonalizedData = async () => {
      if (!user) return [];
      const recipientsUrl = `${supabaseUrl}/rest/v1/blip_recipients?select=blip_id&recipient_id=eq.${user.id}`;
      const response = await fetch(recipientsUrl, {
        method: 'GET',
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${userToken || anonKey}`,
          'Content-Type': 'application/json',
        },
      });
      if (!response.ok) return [];
      return response.json();
    };

    // Execute all fetches in parallel - MAJOR PERFORMANCE GAIN
    const [allBlips, friendRequests, blockedUserIds, personalizedRecipients] = await Promise.all([
      fetchBlipsData(),
      fetchFriendsData(),
      fetchBlockedData(),
      fetchPersonalizedData(),
    ]);

    logger.log('✅ [getNearbyBlips] Query returned blips:', allBlips.length);

    // Process friends data
    const friendIds: Set<string> = new Set(
      friendRequests.map((req: any) =>
        req.sender_id === user?.id ? req.receiver_id : req.sender_id
      )
    );
    logger.log('✅ [getNearbyBlips] User has', friendIds.size, 'friends');
    logger.log('✅ [getNearbyBlips] Blocked users (both ways):', blockedUserIds.size);

    // Process personalized blips data
    const personalizedBlipIds: Set<string> = new Set(personalizedRecipients.map((r: any) => r.blip_id));
    logger.log('✅ [getNearbyBlips] User is recipient of', personalizedBlipIds.size, 'personalized blips');

    // Fetch user privacy settings in a separate batch query (after we have allBlips)
    const uniqueUserIds = [...new Set(allBlips.map((b: any) => b.user_id))];
    const userPrivacyMap = new Map<string, boolean>();

    if (uniqueUserIds.length > 0) {
      try {
        const userIdsFilter = uniqueUserIds.map(id => `id.eq.${id}`).join(',');
        const usersUrl = `${supabaseUrl}/rest/v1/users?select=id,is_private&or=(${userIdsFilter})`;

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
            userPrivacyMap.set(u.id, u.is_private === true);
          });
          logger.log('✅ [getNearbyBlips] Fetched privacy settings for', userPrivacyMap.size, 'users');
        }
      } catch (error) {
        logger.error('Error fetching user privacy settings:', error);
      }
    }

    // Add user privacy data to blips
    let filteredBlips = allBlips.map((blip: any) => ({
      ...blip,
      user: {
        is_private: userPrivacyMap.get(blip.user_id) || false
      }
    }));

    // Filter blips based on visibility and private profile logic
    filteredBlips = filteredBlips.filter(blip => {
      // Always show own blips
      if (user && blip.user_id === user.id) return true;

      // PERSONALIZED BLIP FILTER: Hide personalized blips from non-recipients
      // If a blip is personalized, only show it to the creator (already handled above) or recipients
      if (blip.is_personalized === true) {
        // If user is not authenticated or not in recipients list, hide the blip
        return user && personalizedBlipIds.has(blip.id);
      }

      // BLOCK FILTER: Hide blips from blocked users (both ways)
      // If the blip owner is in the blocked list, hide the blip
      if (blockedUserIds.has(blip.user_id)) {
        return false;
      }

      // Check visibility field first (takes priority over private profile logic)
      if (blip.visibility === 'friends_only') {
        // For friends-only blips, only show if viewer is a friend of the owner
        return user && friendIds.has(blip.user_id);
      }

      // Private Profile Logic:
      // If the blip owner has a private profile, filter based on category
      const ownerIsPrivate = blip.user?.is_private === true;
      const categoryName = blip.category?.name?.toLowerCase();
      const isGeneralCategory = categoryName === 'general';

      if (ownerIsPrivate && !isGeneralCategory) {
        // Private profile + non-General category = friends-only
        // Only show if viewer is friends with the owner
        return user && friendIds.has(blip.user_id);
      }

      // Show public blips (either visibility='public' or is_public=true)
      // Also show General category blips from private profiles (always public on map)
      if (blip.visibility === 'public' || blip.is_public || (ownerIsPrivate && isGeneralCategory)) {
        return true;
      }

      // Hide all other blips
      return false;
    });

    logger.log('✅ [getNearbyBlips] After visibility & privacy filter:', filteredBlips.length, 'blips');

    // Calculate distances and filter by radius
    const blipsWithDistance = filteredBlips.map(blip => {
      const distance_meters = calculateDistance(latitude, longitude, blip.latitude, blip.longitude);
      return {
        ...blip,
        distance_meters,
      };
    });

    logger.log('📏 [getNearbyBlips] Distances calculated. Radius filter:', radiusMeters);
    if (blipsWithDistance.length > 0) {
      logger.log('📏 [getNearbyBlips] Sample distances:',
        blipsWithDistance.slice(0, 3).map(b => `${Math.round(b.distance_meters)}m`)
      );
    }

    const nearbyBlips = blipsWithDistance.filter(blip => blip.distance_meters <= radiusMeters);
    logger.log('✅ [getNearbyBlips] After distance filter:', nearbyBlips.length, 'blips');

    if (user && nearbyBlips.length > 0) {
      // Get all blip IDs
      const blipIds = nearbyBlips.map(b => b.id);

      // Check which blips the user has viewed using HTTP fetch workaround
      try {
        // Build query for blip_views with user ID and blip IDs filter
        const blipIdsFilter = blipIds.map(id => `blip_id.eq.${id}`).join(',');
        const viewsUrl = `${supabaseUrl}/rest/v1/blip_views?select=blip_id,viewed_at&viewer_id=eq.${user.id}&or=(${blipIdsFilter})`;

        logger.log('[getNearbyBlips] Fetching viewed blips via HTTP...');
        const viewsResponse = await fetch(viewsUrl, {
          method: 'GET',
          headers: {
            'apikey': anonKey,
            'Authorization': `Bearer ${userToken || anonKey}`,
            'Content-Type': 'application/json',
          },
        });

        if (viewsResponse.ok) {
          const viewedBlips = await viewsResponse.json();
          const viewedBlipMap = new Map(viewedBlips?.map((v: any) => [v.blip_id, v.viewed_at]) || []);
          logger.log('[getNearbyBlips] User has viewed', viewedBlipMap.size, 'blips');

          // Calculate 24 hours ago timestamp
          const oneDayAgo = new Date();
          oneDayAgo.setDate(oneDayAgo.getDate() - 1);

          // Filter out viewed blips older than 24 hours (except own blips)
          // After 24 hours, blips move to "Recently Viewed" section for 6 more days
          const filteredBlips = nearbyBlips.filter(blip => {
            // Always show own blips
            if (blip.user_id === user.id) return true;

            // Check if blip was viewed
            const viewedAt = viewedBlipMap.get(blip.id);
            if (!viewedAt) return true; // Not viewed yet, show it

            // Hide if viewed more than 24 hours ago
            const viewDate = new Date(viewedAt);
            return viewDate > oneDayAgo;
          });

          logger.log('[getNearbyBlips] After 24-hour filter:', filteredBlips.length, 'blips');

          // Add has_viewed flag to each blip
          const result = filteredBlips.map(blip => ({
            ...blip,
            has_viewed: viewedBlipMap.has(blip.id),
          }));
          // Cache for 2 minutes
          cache.set(cacheKey, result, 2 * 60 * 1000);
          return result;
        } else {
          logger.warn('[getNearbyBlips] Failed to fetch viewed blips:', viewsResponse.status);
          // Return blips without has_viewed flag on error
          const result = nearbyBlips.map(blip => ({
            ...blip,
            has_viewed: false,
          }));
          cache.set(cacheKey, result, 2 * 60 * 1000);
          return result;
        }
      } catch (viewError) {
        logger.error('Error checking viewed blips:', viewError);
        // Return blips without has_viewed flag on view error
        const result = nearbyBlips.map(blip => ({
          ...blip,
          has_viewed: false,
        }));
        cache.set(cacheKey, result, 2 * 60 * 1000);
        return result;
      }
    }

    // Return blips with has_viewed flag set to false
    const result = nearbyBlips.map(blip => ({
      ...blip,
      has_viewed: false,
    }));
    // PERFORMANCE OPTIMIZATION: Cache result for 2 minutes
    cache.set(cacheKey, result, 2 * 60 * 1000);
    return result;
  } catch (error) {
    logger.error('❌ CRITICAL Error in getNearbyBlips:', error);
    // Return empty array but log the error so calling code knows something failed
    return [];
  }
}

/**
 * Get ALL blips for a specific category (no time/view limits - blips live forever in categories!)
 * This allows food bloggers' restaurant blips, etc. to be discoverable forever through categories
 */
export async function getBlipsByCategory(
  categoryId: string,
  latitude: number,
  longitude: number,
  radiusMeters: number = 50000
): Promise<BlipWithDistance[]> {
  try {
    logger.log('🔍 [getBlipsByCategory] Fetching ALL blips for category:', categoryId);

    // Get auth token and API key
    const userToken = await getAccessToken();
    const anonKey = Constants.expoConfig?.extra?.supabaseAnonKey || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';
    const supabaseUrl = Constants.expoConfig?.extra?.supabaseUrl || process.env.EXPO_PUBLIC_SUPABASE_URL || '';

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();

    // Fetch ALL blips for this category (NO LIMIT - blips live forever!)
    // Only exclude blips scheduled for the future
    const now = new Date().toISOString();
    const url = `${supabaseUrl}/rest/v1/blips?select=id,user_id,latitude,longitude,created_at,views_count,visibility,category_id,is_public,scheduled_at,video_url,thumbnail_url,category:categories(name)&category_id=eq.${categoryId}&or=(scheduled_at.is.null,scheduled_at.lte.${now})&order=created_at.desc`;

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

    let allBlips: any[] = await response.json();
    logger.log('✅ [getBlipsByCategory] Query returned blips:', allBlips.length);

    // Fetch user privacy settings
    const uniqueUserIds = [...new Set(allBlips.map(b => b.user_id))];
    const userPrivacyMap = new Map<string, boolean>();

    if (uniqueUserIds.length > 0) {
      try {
        const userIdsFilter = uniqueUserIds.map(id => `id.eq.${id}`).join(',');
        const usersUrl = `${supabaseUrl}/rest/v1/users?select=id,is_private&or=(${userIdsFilter})`;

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
            userPrivacyMap.set(u.id, u.is_private === true);
          });
          logger.log('✅ [getBlipsByCategory] Fetched privacy settings for', userPrivacyMap.size, 'users');
        }
      } catch (error) {
        logger.error('Error fetching user privacy settings:', error);
      }
    }

    // Add user privacy data to blips
    allBlips = allBlips.map(blip => ({
      ...blip,
      user: {
        is_private: userPrivacyMap.get(blip.user_id) || false
      }
    }));

    // Get user's friend IDs if authenticated
    let friendIds: Set<string> = new Set();
    if (user) {
      try {
        const friendsUrl = `${supabaseUrl}/rest/v1/friend_requests?select=sender_id,receiver_id&status=eq.accepted&or=(sender_id.eq.${user.id},receiver_id.eq.${user.id})`;
        const friendsResponse = await fetch(friendsUrl, {
          method: 'GET',
          headers: {
            'apikey': anonKey,
            'Authorization': `Bearer ${userToken || anonKey}`,
            'Content-Type': 'application/json',
          },
        });

        if (friendsResponse.ok) {
          const friendRequests: any[] = await friendsResponse.json();
          friendIds = new Set(
            friendRequests.map(req =>
              req.sender_id === user.id ? req.receiver_id : req.sender_id
            )
          );
          logger.log('✅ [getBlipsByCategory] User has', friendIds.size, 'friends');
        }
      } catch (error) {
        logger.error('Error fetching friends:', error);
      }
    }

    // Get blocked user IDs
    let blockedUserIds: Set<string> = new Set();
    if (user) {
      try {
        blockedUserIds = await getAllBlockedUserIds();
        logger.log('✅ [getBlipsByCategory] Blocked users (both ways):', blockedUserIds.size);
      } catch (error) {
        logger.error('Error fetching blocked users:', error);
      }
    }

    // Filter blips based on visibility and private profile logic
    allBlips = allBlips.filter(blip => {
      // Always show own blips
      if (user && blip.user_id === user.id) return true;

      // Hide blips from blocked users
      if (blockedUserIds.has(blip.user_id)) {
        return false;
      }

      // Check visibility field first
      if (blip.visibility === 'friends_only') {
        return user && friendIds.has(blip.user_id);
      }

      // Private Profile Logic
      const ownerIsPrivate = blip.user?.is_private === true;
      const categoryName = blip.category?.name?.toLowerCase();
      const isGeneralCategory = categoryName === 'general';

      if (ownerIsPrivate && !isGeneralCategory) {
        // Private profile + non-General category = friends-only
        return user && friendIds.has(blip.user_id);
      }

      // Show public blips
      if (blip.visibility === 'public' || blip.is_public || (ownerIsPrivate && isGeneralCategory)) {
        return true;
      }

      return false;
    });

    logger.log('✅ [getBlipsByCategory] After visibility & privacy filter:', allBlips.length, 'blips');

    // Calculate distances and filter by radius
    const blipsWithDistance = allBlips.map(blip => {
      const distance_meters = calculateDistance(latitude, longitude, blip.latitude, blip.longitude);
      return {
        ...blip,
        distance_meters,
      };
    });

    const nearbyBlips = blipsWithDistance.filter(blip => blip.distance_meters <= radiusMeters);
    logger.log('✅ [getBlipsByCategory] After distance filter:', nearbyBlips.length, 'blips');

    // Return blips with has_viewed flag set to false (no 24-hour filter for categories!)
    return nearbyBlips.map(blip => ({
      ...blip,
      has_viewed: false,
    }));
  } catch (error) {
    logger.error('❌ CRITICAL Error in getBlipsByCategory:', error);
    return [];
  }
}

/**
 * Get a single blip by ID
 */
export async function getBlipById(blipId: string): Promise<Blip | null> {
  try {
    const { data, error } = await supabase
      .from('blips')
      .select('*')
      .eq('id', blipId)
      .single();

    if (error) {
      logger.error('Error fetching blip:', error);
      return null;
    }

    return data;
  } catch (error) {
    logger.error('Error in getBlipById:', error);
    return null;
  }
}

/**
 * Update a blip
 */
export async function updateBlip(
  blipId: string,
  updates: UpdateBlipInput
): Promise<Blip | null> {
  try {
    const { data, error } = await supabase
      .from('blips')
      .update({
        ...updates,
        updated_at: new Date().toISOString(),
      })
      .eq('id', blipId)
      .select()
      .single();

    if (error) {
      logger.error('Error updating blip:', error);
      throw error;
    }

    return data;
  } catch (error) {
    logger.error('Error in updateBlip:', error);
    throw error;
  }
}

/**
 * Delete a blip
 */
export async function deleteBlip(blipId: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('blips')
      .delete()
      .eq('id', blipId);

    if (error) {
      logger.error('Error deleting blip:', error);
      return false;
    }

    return true;
  } catch (error) {
    logger.error('Error in deleteBlip:', error);
    return false;
  }
}

/**
 * Increment view count for a blip
 */
export async function incrementBlipViews(blipId: string): Promise<void> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) return;

    // Try to record the view (will fail if user already viewed this blip)
    const { error: insertError } = await supabase.from('blip_views').insert([
      {
        blip_id: blipId,
        viewer_id: user.id,
      },
    ]);

    // If insert failed due to duplicate, don't increment counter
    if (insertError) {
      // Error code 23505 is unique constraint violation
      if (insertError.code === '23505') {
        logger.log('User already viewed this blip');
        return;
      }
      logger.error('Error inserting view:', insertError);
      return;
    }

    // Only increment if this is a new view
    const { error: rpcError } = await supabase.rpc('increment', {
      row_id: blipId,
      table_name: 'blips',
      column_name: 'views_count',
    });

    if (rpcError) {
      logger.error('Error calling increment RPC:', rpcError);
    }
  } catch (error) {
    logger.error('Error incrementing blip views:', error);
  }
}

/**
 * Get user's own blips
 */
export async function getUserBlips(userId?: string): Promise<Blip[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    const targetUserId = userId || user?.id;

    if (!targetUserId) {
      return [];
    }

    // Check if target user is blocked (both ways)
    if (user && targetUserId !== user.id) {
      const blockedUserIds = await getAllBlockedUserIds();
      if (blockedUserIds.has(targetUserId)) {
        logger.log('Cannot fetch blips from blocked user:', targetUserId);
        return [];
      }
    }

    const { data, error } = await supabase
      .from('blips')
      .select('*')
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching user blips:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    logger.error('Error in getUserBlips:', error);
    return [];
  }
}

/**
 * Toggle like on a blip
 */
export async function toggleLike(blipId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if user already liked this blip
    const { data: existingLike } = await supabase
      .from('blip_likes')
      .select('id')
      .eq('blip_id', blipId)
      .eq('user_id', user.id)
      .single();

    if (existingLike) {
      // Unlike
      const { error: deleteError } = await supabase
        .from('blip_likes')
        .delete()
        .eq('blip_id', blipId)
        .eq('user_id', user.id);

      if (deleteError) {
        logger.error('Error deleting like:', deleteError);
        throw deleteError;
      }

      return false;
    } else {
      // Like
      const { error: insertError } = await supabase
        .from('blip_likes')
        .insert([
          {
            blip_id: blipId,
            user_id: user.id,
          },
        ]);

      if (insertError) {
        logger.error('Error inserting like:', insertError);
        throw insertError;
      }

      // Send notification to blip owner
      try {
        // Get blip owner
        const { data: blipData } = await supabase
          .from('blips')
          .select('user_id')
          .eq('id', blipId)
          .single();

        // Get liker's username
        const { data: likerData } = await supabase
          .from('users')
          .select('username')
          .eq('id', user.id)
          .single();

        // Don't send notification if liking own blip
        if (blipData && blipData.user_id !== user.id && likerData) {
          await sendBlipLikeNotification(
            blipData.user_id,
            likerData.username,
            blipId,
            user.id // Pass liker's ID to check for personalized blip
          );
        }
      } catch (notifError) {
        logger.error('Error sending notification:', notifError);
        // Don't fail the like if notification fails
      }

      return true;
    }
  } catch (error) {
    logger.error('Error toggling like:', error);
    throw error;
  }
}

/**
 * Get like count and user's like status for a blip
 */
export async function getBlipLikes(blipId: string): Promise<{ count: number; isLiked: boolean }> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    // Get total like count
    const { count, error: countError } = await supabase
      .from('blip_likes')
      .select('*', { count: 'exact', head: true })
      .eq('blip_id', blipId);

    if (countError) {
      logger.error('Error fetching like count:', countError);
    }

    // Check if current user liked this blip
    let isLiked = false;
    if (user) {
      const { data: userLike } = await supabase
        .from('blip_likes')
        .select('id')
        .eq('blip_id', blipId)
        .eq('user_id', user.id)
        .single();

      isLiked = !!userLike;
    }

    return { count: count || 0, isLiked };
  } catch (error) {
    logger.error('Error in getBlipLikes:', error);
    return { count: 0, isLiked: false };
  }
}

/**
 * Get view count for a blip
 */
export async function getBlipViews(blipId: string): Promise<number> {
  try {
    const { data, error } = await supabase
      .from('blips')
      .select('views_count')
      .eq('id', blipId)
      .single();

    if (error) {
      logger.error('Error fetching view count:', error);
      return 0;
    }

    return data?.views_count || 0;
  } catch (error) {
    logger.error('Error in getBlipViews:', error);
    return 0;
  }
}

/**
 * Get user's scheduled blips
 */
export async function getScheduledBlips(): Promise<Blip[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return [];
    }

    const { data, error } = await supabase
      .from('blips')
      .select('*')
      .eq('user_id', user.id)
      .eq('is_scheduled', true)
      .not('scheduled_at', 'is', null)
      .order('scheduled_at', { ascending: true });

    if (error) {
      logger.error('Error fetching scheduled blips:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error('Error in getScheduledBlips:', error);
    throw error;
  }
}

/**
 * Toggle save on a blip (save/unsave)
 */
export async function toggleSaveBlip(blipId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if user already saved this blip
    const { data: existingSave } = await supabase
      .from('saved_blips')
      .select('id')
      .eq('blip_id', blipId)
      .eq('user_id', user.id)
      .single();

    if (existingSave) {
      // Unsave
      const { error: deleteError } = await supabase
        .from('saved_blips')
        .delete()
        .eq('blip_id', blipId)
        .eq('user_id', user.id);

      if (deleteError) {
        logger.error('Error unsaving blip:', deleteError);
        throw deleteError;
      }

      return false; // Not saved
    } else {
      // Get the blip data to copy into saved_blips
      const { data: blip, error: blipError } = await supabase
        .from('blips')
        .select('latitude, longitude, video_url, thumbnail_url, title, description, duration, category_id, created_at, user_id')
        .eq('id', blipId)
        .single();

      if (blipError || !blip) {
        logger.error('Error fetching blip data:', blipError);
        throw blipError || new Error('Blip not found');
      }

      // Save with copied blip data
      const { error: insertError } = await supabase
        .from('saved_blips')
        .insert([
          {
            blip_id: blipId,
            user_id: user.id,
            latitude: blip.latitude,
            longitude: blip.longitude,
            video_url: blip.video_url,
            thumbnail_url: blip.thumbnail_url,
            title: blip.title,
            description: blip.description,
            duration: blip.duration,
            category_id: blip.category_id,
            blip_created_at: blip.created_at,
            original_user_id: blip.user_id,
          },
        ]);

      if (insertError) {
        logger.error('Error saving blip:', insertError);
        throw insertError;
      }

      return true; // Saved
    }
  } catch (error) {
    logger.error('Error toggling save blip:', error);
    throw error;
  }
}

/**
 * Check if a blip is saved by the current user
 */
export async function isBlipSaved(blipId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return false;
    }

    const { data } = await supabase
      .from('saved_blips')
      .select('id')
      .eq('blip_id', blipId)
      .eq('user_id', user.id)
      .single();

    return !!data;
  } catch (error) {
    logger.error('Error checking if blip is saved:', error);
    return false;
  }
}

/**
 * Get user's saved blips count
 */
export async function getSavedBlipsCount(): Promise<number> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return 0;
    }

    const { count, error } = await supabase
      .from('saved_blips')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id);

    if (error) {
      logger.error('Error fetching saved blips count:', error);
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error('Error in getSavedBlipsCount:', error);
    return 0;
  }
}

/**
 * Get recently viewed blips (viewed 1-7 days ago)
 * These are blips in the "grace period" before permanent removal
 */
export async function getRecentlyViewedBlips(): Promise<BlipWithDistance[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return [];
    }

    // Calculate time windows
    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);

    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    // Get blips viewed between 1-7 days ago (24 hours to 7 days)
    const { data: viewData, error: viewError } = await supabase
      .from('blip_views')
      .select('blip_id, viewed_at')
      .eq('viewer_id', user.id)
      .lt('viewed_at', oneDayAgo.toISOString())
      .gte('viewed_at', sevenDaysAgo.toISOString())
      .order('viewed_at', { ascending: false });

    if (viewError) {
      logger.error('Error fetching recently viewed blips:', viewError);
      return [];
    }

    if (!viewData || viewData.length === 0) {
      return [];
    }

    // Get the actual blip data
    const blipIds = viewData.map(v => v.blip_id);
    const { data: blipsData, error: blipsError } = await supabase
      .from('blips')
      .select('id,user_id,latitude,longitude,created_at,views_count,visibility,category_id,is_public,video_url,thumbnail_url')
      .in('id', blipIds);

    if (blipsError) {
      logger.error('Error fetching blip data:', blipsError);
      return [];
    }

    // Filter out blips from blocked users
    const blockedUserIds = await getAllBlockedUserIds();
    const filteredBlips = (blipsData || []).filter(blip => !blockedUserIds.has(blip.user_id));

    // Add has_viewed flag and distance (distance = 0 since these are previously viewed)
    return filteredBlips.map(blip => ({
      ...blip,
      has_viewed: true,
      distance_meters: 0, // Not relevant for recently viewed
    }));
  } catch (error) {
    logger.error('Error in getRecentlyViewedBlips:', error);
    return [];
  }
}

/**
 * Get user's saved blips
 * Returns saved blip data directly (independent of original blip lifecycle)
 */
export async function getSavedBlips(): Promise<SavedBlip[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return [];
    }

    // Get saved blips with all data (no longer need to join to blips table)
    const { data: savedBlips, error: savedError } = await supabase
      .from('saved_blips')
      .select('*')
      .eq('user_id', user.id)
      .order('saved_at', { ascending: false });

    if (savedError) {
      logger.error('Error fetching saved blips:', savedError);
      return [];
    }

    if (!savedBlips || savedBlips.length === 0) {
      return [];
    }

    // Filter out blips from blocked users (both ways)
    const blockedUserIds = await getAllBlockedUserIds();
    const filteredBlips = savedBlips.filter(blip =>
      blip.original_user_id && !blockedUserIds.has(blip.original_user_id)
    );

    return filteredBlips;
  } catch (error) {
    logger.error('Error in getSavedBlips:', error);
    return [];
  }
}

/**
 * Track a blip view (one view per user per blip)
 * Uses upsert to avoid duplicate entries
 */
export async function trackBlipView(blipId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return false;
    }

    // Don't track views on own blips
    const { data: blip } = await supabase
      .from('blips')
      .select('user_id')
      .eq('id', blipId)
      .single();

    if (blip && blip.user_id === user.id) {
      return false; // Don't track owner's views
    }

    // Upsert the view (insert if new, update viewed_at if exists)
    const { error } = await supabase
      .from('blip_views')
      .upsert(
        {
          blip_id: blipId,
          viewer_id: user.id,
          viewed_at: new Date().toISOString(),
        },
        {
          onConflict: 'blip_id,viewer_id',
        }
      );

    if (error) {
      logger.error('Error tracking blip view:', error);
      return false;
    }

    return true;
  } catch (error) {
    logger.error('Error in trackBlipView:', error);
    return false;
  }
}

export interface BlipViewer {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  is_private: boolean;
  viewed_at: string;
}

/**
 * Get all viewers for a blip (only accessible by blip owner)
 */
export async function getBlipViewers(blipId: string): Promise<BlipViewer[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return [];
    }

    // Verify the user owns this blip (RLS will also enforce this)
    const { data: blip } = await supabase
      .from('blips')
      .select('user_id')
      .eq('id', blipId)
      .single();

    if (!blip || blip.user_id !== user.id) {
      logger.error('User is not the owner of this blip');
      return [];
    }

    // Fetch viewers with their profile information
    const { data, error } = await supabase
      .from('blip_views')
      .select(`
        viewer_id,
        viewed_at,
        users!blip_views_viewer_id_fkey (
          id,
          username,
          display_name,
          avatar_url,
          is_verified,
          is_private
        )
      `)
      .eq('blip_id', blipId)
      .order('viewed_at', { ascending: false });

    if (error) {
      logger.error('Error fetching blip viewers:', error);
      return [];
    }

    if (!data) {
      return [];
    }

    // Transform the data to match BlipViewer interface
    const viewers: BlipViewer[] = data
      .filter((view: any) => view.users) // Filter out deleted users
      .map((view: any) => ({
        id: view.users.id,
        username: view.users.username,
        display_name: view.users.display_name,
        avatar_url: view.users.avatar_url,
        is_verified: view.users.is_verified || false,
        is_private: view.users.is_private || false,
        viewed_at: view.viewed_at,
      }));

    return viewers;
  } catch (error) {
    logger.error('Error in getBlipViewers:', error);
    return [];
  }
}
