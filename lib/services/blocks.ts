import { supabase } from '../supabase';
import { logger } from '../utils/logger';

/**
 * Check if current user has blocked another user
 */
export async function isUserBlocked(blockedUserId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return false;
    }

    const { data, error } = await supabase
      .from('blocks')
      .select('id')
      .eq('blocker_id', user.id)
      .eq('blocked_id', blockedUserId)
      .limit(1);

    if (error) {
      logger.error('Error checking block status:', error);
      return false;
    }

    return (data && data.length > 0);
  } catch (error) {
    logger.error('Error in isUserBlocked:', error);
    return false;
  }
}

/**
 * Check if current user is blocked by another user
 */
export async function isBlockedBy(blockerUserId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return false;
    }

    const { data, error } = await supabase
      .from('blocks')
      .select('id')
      .eq('blocker_id', blockerUserId)
      .eq('blocked_id', user.id)
      .limit(1);

    if (error) {
      logger.error('Error checking if blocked by user:', error);
      return false;
    }

    return (data && data.length > 0);
  } catch (error) {
    logger.error('Error in isBlockedBy:', error);
    return false;
  }
}

/**
 * Block a user
 * This will:
 * - Create block relationship
 * - Remove follows in both directions
 * - Remove/reject any friend requests
 */
export async function blockUser(blockedUserId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if already blocked
    const alreadyBlocked = await isUserBlocked(blockedUserId);
    if (alreadyBlocked) {
      return true; // Already blocked
    }

    // 1. Create the block
    const { data: insertData, error: blockError } = await supabase
      .from('blocks')
      .insert([
        {
          blocker_id: user.id,
          blocked_id: blockedUserId,
        },
      ])
      .select();

    if (blockError) {
      logger.error('Error blocking user:', blockError);
      throw blockError;
    }

    // Verify the block was actually created (RLS can silently fail)
    if (!insertData || insertData.length === 0) {
      logger.error('Block insert appeared to succeed but no row was returned');
      throw new Error('Failed to create block - please check permissions');
    }

    logger.log('Block created successfully:', insertData[0]);

    // 2. Remove follows in both directions
    const { error: followError } = await supabase
      .from('followers')
      .delete()
      .or(`and(follower_id.eq.${user.id},following_id.eq.${blockedUserId}),and(follower_id.eq.${blockedUserId},following_id.eq.${user.id})`);

    if (followError) {
      logger.error('Error removing follows:', followError);
      // Don't throw, continue with blocking
    }

    // 3. Remove/reject friend requests in both directions
    const { error: friendError } = await supabase
      .from('friend_requests')
      .delete()
      .or(`and(sender_id.eq.${user.id},receiver_id.eq.${blockedUserId}),and(sender_id.eq.${blockedUserId},receiver_id.eq.${user.id})`);

    if (friendError) {
      logger.error('Error removing friend requests:', friendError);
      // Don't throw, continue with blocking
    }

    logger.log('User blocked successfully (with follows and friends removed)');
    return true;
  } catch (error) {
    logger.error('Error in blockUser:', error);
    throw error;
  }
}

/**
 * Unblock a user
 */
export async function unblockUser(blockedUserId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('blocks')
      .delete()
      .eq('blocker_id', user.id)
      .eq('blocked_id', blockedUserId);

    if (error) {
      logger.error('Error unblocking user:', error);
      throw error;
    }

    logger.log('User unblocked successfully');
    return true;
  } catch (error) {
    logger.error('Error in unblockUser:', error);
    throw error;
  }
}

/**
 * Get list of blocked user IDs for current user (for bulk filtering)
 */
export async function getBlockedUserIds(): Promise<Set<string>> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return new Set();
    }

    const { data, error } = await supabase
      .from('blocks')
      .select('blocked_id')
      .eq('blocker_id', user.id);

    if (error) {
      logger.error('Error fetching blocked user IDs:', error);
      return new Set();
    }

    const blockedIds = new Set<string>();
    data?.forEach(block => {
      blockedIds.add(block.blocked_id);
    });

    return blockedIds;
  } catch (error) {
    logger.error('Error in getBlockedUserIds:', error);
    return new Set();
  }
}

/**
 * Get list of user IDs who have blocked the current user (for filtering)
 */
export async function getUsersWhoBlockedMe(): Promise<Set<string>> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return new Set();
    }

    const { data, error } = await supabase
      .from('blocks')
      .select('blocker_id')
      .eq('blocked_id', user.id);

    if (error) {
      logger.error('Error fetching users who blocked me:', error);
      return new Set();
    }

    const blockerIds = new Set<string>();
    data?.forEach(block => {
      blockerIds.add(block.blocker_id);
    });

    return blockerIds;
  } catch (error) {
    logger.error('Error in getUsersWhoBlockedMe:', error);
    return new Set();
  }
}

/**
 * Get combined set of all user IDs to filter out
 * BIDIRECTIONAL BLOCKING: Returns BOTH users I blocked AND users who blocked me
 * (Neither party can see each other's content, search for each other, or send friend requests)
 */
export async function getAllBlockedUserIds(): Promise<Set<string>> {
  try {
    // Get users who blocked me
    const blockedMe = await getUsersWhoBlockedMe();

    // Get users I blocked
    const iBlocked = await getBlockedUserIds();

    // Combine both sets for bidirectional blocking
    const allBlocked = new Set([...blockedMe, ...iBlocked]);

    return allBlocked;
  } catch (error) {
    logger.error('Error in getAllBlockedUserIds:', error);
    return new Set();
  }
}
