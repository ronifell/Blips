import { supabase } from '../supabase';
import { logger } from '../utils/logger';
import { getCurrentUserId } from './auth';

export interface ExplorerUser {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  is_verified: boolean;
  follower_count: number;
  friend_count: number;
  blip_count: number;
  last_blip_at: string | null;
}

/**
 * Get users for the Explorer page with their stats
 * Excludes the current user and orders by recent activity or blip count
 */
export async function getExplorerUsers(limit: number = 25): Promise<ExplorerUser[]> {
  try {
    const currentUserId = await getCurrentUserId();

    // Fetch users with their stats
    const { data, error } = await supabase
      .from('users')
      .select(`
        id,
        username,
        display_name,
        avatar_url,
        is_verified,
        follower_count:follows!follows_following_id_fkey(count),
        friend_count:friend_requests!friend_requests_receiver_id_fkey(count),
        blip_count:blips!blips_user_id_fkey(count),
        last_blip:blips!blips_user_id_fkey(created_at)
      `)
      .neq('id', currentUserId || '')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) {
      logger.error('Error fetching explorer users:', error);
      return [];
    }

    if (!data) {
      return [];
    }

    // Transform the data to match our ExplorerUser interface
    // Note: Supabase aggregates will need to be processed differently
    // Let's use a simpler approach with RPC function or manual queries

    return [];
  } catch (error) {
    logger.error('Error in getExplorerUsers:', error);
    return [];
  }
}

/**
 * Get users for the Explorer page with their stats (optimized version using manual queries)
 */
export async function getExplorerUsersOptimized(limit: number = 25): Promise<ExplorerUser[]> {
  try {
    const currentUserId = await getCurrentUserId();

    // First, get basic user info
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, username, display_name, avatar_url, is_verified')
      .neq('id', currentUserId || '')
      .limit(limit);

    if (usersError) {
      logger.error('Error fetching users:', usersError);
      return [];
    }

    if (!users || users.length === 0) {
      return [];
    }

    const userIds = users.map(u => u.id);

    // Get follower counts
    const { data: followerCounts } = await supabase
      .from('follows')
      .select('following_id')
      .in('following_id', userIds);

    // Get friend counts (only accepted friend requests)
    const { data: friendCounts } = await supabase
      .from('friend_requests')
      .select('sender_id, receiver_id')
      .eq('status', 'accepted')
      .or(userIds.map(id => `sender_id.eq.${id},receiver_id.eq.${id}`).join(','));

    // Get blip counts and last blip timestamps
    const { data: blipData } = await supabase
      .from('blips')
      .select('user_id, created_at')
      .in('user_id', userIds)
      .order('created_at', { ascending: false });

    // Process counts
    const followerMap = new Map<string, number>();
    followerCounts?.forEach(f => {
      followerMap.set(f.following_id, (followerMap.get(f.following_id) || 0) + 1);
    });

    const friendMap = new Map<string, number>();
    friendCounts?.forEach(f => {
      // Count each user in the friend request
      friendMap.set(f.sender_id, (friendMap.get(f.sender_id) || 0) + 1);
      friendMap.set(f.receiver_id, (friendMap.get(f.receiver_id) || 0) + 1);
    });

    const blipCountMap = new Map<string, number>();
    const lastBlipMap = new Map<string, string>();
    blipData?.forEach(b => {
      blipCountMap.set(b.user_id, (blipCountMap.get(b.user_id) || 0) + 1);
      if (!lastBlipMap.has(b.user_id)) {
        lastBlipMap.set(b.user_id, b.created_at);
      }
    });

    // Combine all data
    const explorerUsers: ExplorerUser[] = users.map(user => ({
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      is_verified: user.is_verified || false,
      follower_count: followerMap.get(user.id) || 0,
      friend_count: friendMap.get(user.id) || 0,
      blip_count: blipCountMap.get(user.id) || 0,
      last_blip_at: lastBlipMap.get(user.id) || null,
    }));

    // Sort by blip count (most active users first)
    explorerUsers.sort((a, b) => {
      // First sort by blip count
      if (b.blip_count !== a.blip_count) {
        return b.blip_count - a.blip_count;
      }
      // Then by last blip timestamp
      if (b.last_blip_at && a.last_blip_at) {
        return new Date(b.last_blip_at).getTime() - new Date(a.last_blip_at).getTime();
      }
      if (b.last_blip_at) return 1;
      if (a.last_blip_at) return -1;
      return 0;
    });

    return explorerUsers;
  } catch (error) {
    logger.error('Error in getExplorerUsersOptimized:', error);
    return [];
  }
}

/**
 * Get trending users based on views, interactions, friend requests, and follows
 * Trending algorithm: views (35%) + interactions (30%) + friend requests (20%) + follows (15%)
 */
export async function getTrendingUsers(limit: number = 30): Promise<ExplorerUser[]> {
  try {
    const currentUserId = await getCurrentUserId();

    // Get all users except current user
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, username, display_name, avatar_url, is_verified')
      .neq('id', currentUserId || '')
      .limit(100); // Get more users to score, then trim to limit

    if (usersError || !users || users.length === 0) {
      logger.error('Error fetching users for trending:', usersError);
      return [];
    }

    const userIds = users.map(u => u.id);

    // Get follower counts
    const { data: followerCounts } = await supabase
      .from('follows')
      .select('following_id')
      .in('following_id', userIds);

    // Get recent follows (last 7 days) for trending calculation
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const { data: recentFollows } = await supabase
      .from('follows')
      .select('following_id')
      .in('following_id', userIds)
      .gte('created_at', sevenDaysAgo.toISOString());

    // Get friend counts (only accepted friend requests)
    const { data: friendCounts } = await supabase
      .from('friend_requests')
      .select('sender_id, receiver_id')
      .eq('status', 'accepted')
      .or(userIds.map(id => `sender_id.eq.${id},receiver_id.eq.${id}`).join(','));

    // Get blip data
    const { data: blipData } = await supabase
      .from('blips')
      .select('id, user_id, created_at')
      .in('user_id', userIds);

    // Get view counts for each blip
    const blipIds = blipData?.map(b => b.id) || [];
    const { data: viewData } = await supabase
      .from('blip_views')
      .select('blip_id')
      .in('blip_id', blipIds);

    // Get comment counts (interactions)
    const { data: commentData } = await supabase
      .from('blip_comments')
      .select('blip_id')
      .in('blip_id', blipIds);

    // Get like counts on comments
    const { data: commentIds } = await supabase
      .from('blip_comments')
      .select('id, blip_id')
      .in('blip_id', blipIds);

    const commentIdList = commentIds?.map(c => c.id) || [];
    const { data: likeData } = await supabase
      .from('blip_comment_likes')
      .select('comment_id')
      .in('comment_id', commentIdList);

    // Get recent friend requests (last 7 days)
    const { data: recentFriendRequests } = await supabase
      .from('friend_requests')
      .select('receiver_id')
      .in('receiver_id', userIds)
      .gte('created_at', sevenDaysAgo.toISOString());

    // Build maps for scoring
    const blipToUserMap = new Map<string, string>();
    const blipCountMap = new Map<string, number>();
    const lastBlipMap = new Map<string, string>();
    blipData?.forEach(b => {
      blipToUserMap.set(b.id, b.user_id);
      blipCountMap.set(b.user_id, (blipCountMap.get(b.user_id) || 0) + 1);
      if (!lastBlipMap.has(b.user_id)) {
        lastBlipMap.set(b.user_id, b.created_at);
      }
    });

    // Calculate view counts per user
    const viewCountMap = new Map<string, number>();
    viewData?.forEach(v => {
      const userId = blipToUserMap.get(v.blip_id);
      if (userId) {
        viewCountMap.set(userId, (viewCountMap.get(userId) || 0) + 1);
      }
    });

    // Calculate interaction counts (comments + likes) per user
    const interactionCountMap = new Map<string, number>();
    commentData?.forEach(c => {
      const userId = blipToUserMap.get(c.blip_id);
      if (userId) {
        interactionCountMap.set(userId, (interactionCountMap.get(userId) || 0) + 1);
      }
    });

    const commentToBlipMap = new Map<string, string>();
    commentIds?.forEach(c => {
      commentToBlipMap.set(c.id, c.blip_id);
    });

    likeData?.forEach(l => {
      const blipId = commentToBlipMap.get(l.comment_id);
      if (blipId) {
        const userId = blipToUserMap.get(blipId);
        if (userId) {
          interactionCountMap.set(userId, (interactionCountMap.get(userId) || 0) + 1);
        }
      }
    });

    // Calculate recent friend request counts
    const friendRequestCountMap = new Map<string, number>();
    recentFriendRequests?.forEach(fr => {
      friendRequestCountMap.set(fr.receiver_id, (friendRequestCountMap.get(fr.receiver_id) || 0) + 1);
    });

    // Calculate recent follow counts
    const recentFollowCountMap = new Map<string, number>();
    recentFollows?.forEach(f => {
      recentFollowCountMap.set(f.following_id, (recentFollowCountMap.get(f.following_id) || 0) + 1);
    });

    // Calculate follower and friend counts
    const followerMap = new Map<string, number>();
    followerCounts?.forEach(f => {
      followerMap.set(f.following_id, (followerMap.get(f.following_id) || 0) + 1);
    });

    const friendMap = new Map<string, number>();
    friendCounts?.forEach(f => {
      friendMap.set(f.sender_id, (friendMap.get(f.sender_id) || 0) + 1);
      friendMap.set(f.receiver_id, (friendMap.get(f.receiver_id) || 0) + 1);
    });

    // Calculate trending score for each user
    // Formula: (views * 0.35) + (interactions * 0.30) + (friend_requests * 0.20) + (follows * 0.15)
    const usersWithScores = users.map(user => {
      const views = viewCountMap.get(user.id) || 0;
      const interactions = interactionCountMap.get(user.id) || 0;
      const friendRequests = friendRequestCountMap.get(user.id) || 0;
      const follows = recentFollowCountMap.get(user.id) || 0;

      const trendingScore = (views * 0.35) + (interactions * 0.30) + (friendRequests * 0.20) + (follows * 0.15);

      return {
        id: user.id,
        username: user.username,
        display_name: user.display_name,
        avatar_url: user.avatar_url,
        is_verified: user.is_verified || false,
        follower_count: followerMap.get(user.id) || 0,
        friend_count: friendMap.get(user.id) || 0,
        blip_count: blipCountMap.get(user.id) || 0,
        last_blip_at: lastBlipMap.get(user.id) || null,
        trendingScore,
      };
    });

    // Sort by trending score (highest first) and return top results
    usersWithScores.sort((a, b) => b.trendingScore - a.trendingScore);

    return usersWithScores.slice(0, limit).map(({ trendingScore, ...user }) => user);
  } catch (error) {
    logger.error('Error in getTrendingUsers:', error);
    return [];
  }
}

/**
 * Search explorer users by username or display name
 */
export async function searchExplorerUsers(
  query: string,
  limit: number = 25
): Promise<ExplorerUser[]> {
  try {
    const currentUserId = await getCurrentUserId();

    if (query.trim().length === 0) {
      return getTrendingUsers(limit);
    }

    // First, get basic user info matching the search query
    const { data: users, error: usersError } = await supabase
      .from('users')
      .select('id, username, display_name, avatar_url, is_verified')
      .or(`username.ilike.%${query}%,display_name.ilike.%${query}%`)
      .neq('id', currentUserId || '')
      .limit(limit);

    if (usersError) {
      logger.error('Error searching users:', usersError);
      return [];
    }

    if (!users || users.length === 0) {
      return [];
    }

    const userIds = users.map(u => u.id);

    // Get follower counts
    const { data: followerCounts } = await supabase
      .from('follows')
      .select('following_id')
      .in('following_id', userIds);

    // Get friend counts (only accepted friend requests)
    const { data: friendCounts } = await supabase
      .from('friend_requests')
      .select('sender_id, receiver_id')
      .eq('status', 'accepted')
      .or(userIds.map(id => `sender_id.eq.${id},receiver_id.eq.${id}`).join(','));

    // Get blip counts and last blip timestamps
    const { data: blipData } = await supabase
      .from('blips')
      .select('user_id, created_at')
      .in('user_id', userIds)
      .order('created_at', { ascending: false });

    // Process counts
    const followerMap = new Map<string, number>();
    followerCounts?.forEach(f => {
      followerMap.set(f.following_id, (followerMap.get(f.following_id) || 0) + 1);
    });

    const friendMap = new Map<string, number>();
    friendCounts?.forEach(f => {
      // Count each user in the friend request
      friendMap.set(f.sender_id, (friendMap.get(f.sender_id) || 0) + 1);
      friendMap.set(f.receiver_id, (friendMap.get(f.receiver_id) || 0) + 1);
    });

    const blipCountMap = new Map<string, number>();
    const lastBlipMap = new Map<string, string>();
    blipData?.forEach(b => {
      blipCountMap.set(b.user_id, (blipCountMap.get(b.user_id) || 0) + 1);
      if (!lastBlipMap.has(b.user_id)) {
        lastBlipMap.set(b.user_id, b.created_at);
      }
    });

    // Combine all data
    const explorerUsers: ExplorerUser[] = users.map(user => ({
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      avatar_url: user.avatar_url,
      is_verified: user.is_verified || false,
      follower_count: followerMap.get(user.id) || 0,
      friend_count: friendMap.get(user.id) || 0,
      blip_count: blipCountMap.get(user.id) || 0,
      last_blip_at: lastBlipMap.get(user.id) || null,
    }));

    return explorerUsers;
  } catch (error) {
    logger.error('Error in searchExplorerUsers:', error);
    return [];
  }
}
