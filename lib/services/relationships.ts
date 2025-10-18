import { supabase } from '../supabase';
import { logger } from '../utils/logger';

export type RelationshipStatus = 'friends' | 'following' | 'none';

interface RelationshipInfo {
  status: RelationshipStatus;
  isFriend: boolean;
  isFollowing: boolean;
}

/**
 * Check if two users are friends (have an accepted friend request)
 */
export async function areFriends(userId1: string, userId2: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('friend_requests')
      .select('id')
      .eq('status', 'accepted')
      .or(`and(sender_id.eq.${userId1},receiver_id.eq.${userId2}),and(sender_id.eq.${userId2},receiver_id.eq.${userId1})`)
      .limit(1);

    if (error) {
      logger.error('Error checking friend status:', error);
      return false;
    }

    return (data && data.length > 0);
  } catch (error) {
    logger.error('Error in areFriends:', error);
    return false;
  }
}

/**
 * Check if user1 is following user2
 */
export async function isFollowing(followerId: string, followingId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('follows')
      .select('id')
      .eq('follower_id', followerId)
      .eq('following_id', followingId)
      .limit(1);

    if (error) {
      logger.error('Error checking follow status:', error);
      return false;
    }

    return (data && data.length > 0);
  } catch (error) {
    logger.error('Error in isFollowing:', error);
    return false;
  }
}

/**
 * Get comprehensive relationship info between current user and another user
 */
export async function getRelationshipInfo(currentUserId: string | null, targetUserId: string): Promise<RelationshipInfo> {
  // If no current user, they're not related
  if (!currentUserId) {
    return {
      status: 'none',
      isFriend: false,
      isFollowing: false,
    };
  }

  // If viewing own profile, treat as friends (full access)
  if (currentUserId === targetUserId) {
    return {
      status: 'friends',
      isFriend: true,
      isFollowing: false,
    };
  }

  try {
    // Check friendship status
    const friends = await areFriends(currentUserId, targetUserId);

    if (friends) {
      return {
        status: 'friends',
        isFriend: true,
        isFollowing: false, // Friends implies following, but we return the higher status
      };
    }

    // Check following status
    const following = await isFollowing(currentUserId, targetUserId);

    if (following) {
      return {
        status: 'following',
        isFriend: false,
        isFollowing: true,
      };
    }

    // No relationship
    return {
      status: 'none',
      isFriend: false,
      isFollowing: false,
    };
  } catch (error) {
    logger.error('Error in getRelationshipInfo:', error);
    return {
      status: 'none',
      isFriend: false,
      isFollowing: false,
    };
  }
}

/**
 * Get friend IDs for a user (for bulk operations)
 */
export async function getFriendIds(userId: string): Promise<Set<string>> {
  try {
    const { data, error } = await supabase
      .from('friend_requests')
      .select('sender_id, receiver_id')
      .eq('status', 'accepted')
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`);

    if (error) {
      logger.error('Error fetching friend IDs:', error);
      return new Set();
    }

    const friendIds = new Set<string>();
    data?.forEach(req => {
      const friendId = req.sender_id === userId ? req.receiver_id : req.sender_id;
      friendIds.add(friendId);
    });

    return friendIds;
  } catch (error) {
    logger.error('Error in getFriendIds:', error);
    return new Set();
  }
}
