import { supabase } from '../supabase';
import {
  VideoReply,
  CreateVideoReplyInput,
  UpdateVideoReplyInput,
  VideoReplyGroup,
  CanReplyResponse,
} from '../../types/video-reply';
import { logger } from '../utils/logger';
import { sendVideoReplyNotification, sendVideoReplyLikeNotification } from './notifications';

/**
 * Create a new video reply to a blip
 */
export async function createVideoReply(input: CreateVideoReplyInput): Promise<VideoReply | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      logger.error('[createVideoReply] User not authenticated');
      throw new Error('User not authenticated');
    }

    logger.log('[createVideoReply] Creating video reply for blip:', input.blip_id);

    // Check if user can reply (2 per 24 hours limit)
    const canReply = await canUserReplyToBlip(input.blip_id, user.id);
    if (!canReply.canReply) {
      logger.error('[createVideoReply] User has reached reply limit');
      throw new Error(`You can only send 2 video replies per blip within 24 hours. You have ${canReply.remainingReplies} remaining.`);
    }

    const { data, error } = await supabase
      .from('video_replies')
      .insert({
        blip_id: input.blip_id,
        replied_by: user.id,
        video_url: input.video_url,
        thumbnail_url: input.thumbnail_url || null,
        location_lat: input.location_lat,
        location_lon: input.location_lon,
        is_read: false,
      })
      .select()
      .single();

    if (error) {
      logger.error('[createVideoReply] Error creating video reply:', error);
      // Throw with a user-friendly message that includes the actual error
      const errorMessage = error.message || 'Unknown database error';
      throw new Error(errorMessage);
    }

    logger.log('[createVideoReply] Video reply created successfully:', data.id);

    // Send push notification to blip owner
    try {
      // Get blip owner and replier info for notification
      const { data: blipData } = await supabase
        .from('blips')
        .select('user_id')
        .eq('id', input.blip_id)
        .single();

      const { data: replierData } = await supabase
        .from('users')
        .select('username')
        .eq('id', user.id)
        .single();

      if (blipData && replierData && blipData.user_id !== user.id) {
        // Don't send notification if replying to own blip
        await sendVideoReplyNotification(
          blipData.user_id,
          replierData.username,
          input.blip_id,
          data.id,
          user.id // Pass replier's ID to check for personalized blip
        );
        logger.log('[createVideoReply] Push notification sent to blip owner');
      }
    } catch (notifError) {
      // Don't fail the video reply creation if notification fails
      logger.error('[createVideoReply] Failed to send push notification:', notifError);
    }

    return data;
  } catch (error) {
    logger.error('[createVideoReply] Failed to create video reply:', error);
    // Re-throw the error instead of swallowing it
    throw error;
  }
}

/**
 * Get all video replies for a specific blip (blip owner only)
 */
export async function getVideoRepliesForBlip(blipId: string): Promise<VideoReply[]> {
  try {
    logger.log('[getVideoRepliesForBlip] Fetching replies for blip:', blipId);

    const { data, error } = await supabase
      .from('video_replies')
      .select(`
        *,
        replier:users!video_replies_replied_by_fkey(
          id,
          username,
          avatar_url
        )
      `)
      .eq('blip_id', blipId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('[getVideoRepliesForBlip] Error fetching video replies:', error);
      throw error;
    }

    logger.log(`[getVideoRepliesForBlip] Found ${data?.length || 0} replies`);

    // Check which replies the current user has liked
    const { data: { user } } = await supabase.auth.getUser();
    if (user && data && data.length > 0) {
      const replyIds = data.map(r => r.id);
      const { data: likes } = await supabase
        .from('video_reply_likes')
        .select('reply_id')
        .eq('user_id', user.id)
        .in('reply_id', replyIds);

      const likedReplyIds = new Set(likes?.map(l => l.reply_id) || []);

      return data.map(reply => ({
        ...reply,
        hasLiked: likedReplyIds.has(reply.id),
      }));
    }

    return data || [];
  } catch (error) {
    logger.error('[getVideoRepliesForBlip] Failed to fetch video replies:', error);
    return [];
  }
}

/**
 * Get grouped video replies for all of the current user's blips
 * Grouped by blip with count of total and unread replies
 */
export async function getVideoReplyGroupsForUser(): Promise<VideoReplyGroup[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      logger.error('[getVideoReplyGroupsForUser] User not authenticated');
      return [];
    }

    logger.log('[getVideoReplyGroupsForUser] Fetching video reply groups for user:', user.id);

    // First get all blips owned by the user
    const { data: userBlips, error: userBlipsError } = await supabase
      .from('blips')
      .select('id')
      .eq('user_id', user.id);

    if (userBlipsError) {
      logger.error('[getVideoReplyGroupsForUser] Error fetching user blips:', userBlipsError);
      throw userBlipsError;
    }

    const userBlipIds = (userBlips || []).map(b => b.id);

    if (userBlipIds.length === 0) {
      logger.log('[getVideoReplyGroupsForUser] User has no blips');
      return [];
    }

    // Then get all video replies for those blips
    const { data: blipsWithReplies, error: blipsError } = await supabase
      .from('video_replies')
      .select('blip_id')
      .in('blip_id', userBlipIds);

    if (blipsError) {
      logger.error('[getVideoReplyGroupsForUser] Error fetching blips with replies:', blipsError);
      throw blipsError;
    }

    const uniqueBlipIds = [...new Set((blipsWithReplies || []).map(r => r.blip_id))];

    if (uniqueBlipIds.length === 0) {
      logger.log('[getVideoReplyGroupsForUser] No blips with replies found');
      return [];
    }

    // Get blip details
    const { data: blips, error: blipDetailsError } = await supabase
      .from('blips')
      .select('id, video_url, thumbnail_url')
      .in('id', uniqueBlipIds);

    if (blipDetailsError) {
      logger.error('[getVideoReplyGroupsForUser] Error fetching blip details:', blipDetailsError);
      throw blipDetailsError;
    }

    // Get all replies for these blips
    const groups: VideoReplyGroup[] = [];

    for (const blip of blips || []) {
      const replies = await getVideoRepliesForBlip(blip.id);
      const unreadCount = replies.filter(r => !r.is_read).length;
      const latestReply = replies[0]; // Already sorted by created_at DESC

      if (latestReply) {
        groups.push({
          blip_id: blip.id,
          blip_video_url: blip.video_url,
          blip_thumbnail_url: blip.thumbnail_url,
          total_replies: replies.length,
          unread_replies: unreadCount,
          latest_reply: latestReply,
          replies: replies,
        });
      }
    }

    // Sort groups by latest reply date
    groups.sort((a, b) =>
      new Date(b.latest_reply.created_at).getTime() - new Date(a.latest_reply.created_at).getTime()
    );

    logger.log(`[getVideoReplyGroupsForUser] Found ${groups.length} blips with replies`);
    return groups;
  } catch (error) {
    logger.error('[getVideoReplyGroupsForUser] Failed to fetch video reply groups:', error);
    return [];
  }
}

/**
 * Delete a video reply (by reply creator or blip owner)
 */
export async function deleteVideoReply(replyId: string): Promise<boolean> {
  try {
    logger.log('[deleteVideoReply] Deleting video reply:', replyId);

    const { error } = await supabase
      .from('video_replies')
      .delete()
      .eq('id', replyId);

    if (error) {
      logger.error('[deleteVideoReply] Error deleting video reply:', error);
      throw error;
    }

    logger.log('[deleteVideoReply] Video reply deleted successfully');
    return true;
  } catch (error) {
    logger.error('[deleteVideoReply] Failed to delete video reply:', error);
    return false;
  }
}

/**
 * Report a video reply for inappropriate content
 */
export async function reportVideoReply(
  replyId: string,
  reason: string,
  additionalDetails?: string
): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      logger.error('[reportVideoReply] User not authenticated');
      throw new Error('User not authenticated');
    }

    logger.log('[reportVideoReply] Reporting video reply:', replyId);

    const { error } = await supabase
      .from('video_reply_reports')
      .insert({
        reply_id: replyId,
        reported_by: user.id,
        reason,
        additional_details: additionalDetails || null,
        status: 'pending',
      });

    if (error) {
      logger.error('[reportVideoReply] Error reporting video reply:', error);
      throw error;
    }

    logger.log('[reportVideoReply] Video reply reported successfully');
    return true;
  } catch (error) {
    logger.error('[reportVideoReply] Failed to report video reply:', error);
    return false;
  }
}

/**
 * Mark a video reply as read
 */
export async function markVideoReplyAsRead(replyId: string): Promise<boolean> {
  try {
    logger.log('[markVideoReplyAsRead] Marking reply as read:', replyId);

    const { error } = await supabase
      .from('video_replies')
      .update({ is_read: true })
      .eq('id', replyId);

    if (error) {
      logger.error('[markVideoReplyAsRead] Error marking reply as read:', error);
      throw error;
    }

    logger.log('[markVideoReplyAsRead] Reply marked as read');
    return true;
  } catch (error) {
    logger.error('[markVideoReplyAsRead] Failed to mark reply as read:', error);
    return false;
  }
}

/**
 * Mark all video replies for a blip as read
 */
export async function markAllRepliesAsRead(blipId: string): Promise<boolean> {
  try {
    logger.log('[markAllRepliesAsRead] Marking all replies as read for blip:', blipId);

    const { error } = await supabase
      .from('video_replies')
      .update({ is_read: true })
      .eq('blip_id', blipId)
      .eq('is_read', false);

    if (error) {
      logger.error('[markAllRepliesAsRead] Error marking replies as read:', error);
      throw error;
    }

    logger.log('[markAllRepliesAsRead] All replies marked as read');
    return true;
  } catch (error) {
    logger.error('[markAllRepliesAsRead] Failed to mark all replies as read:', error);
    return false;
  }
}

/**
 * Like a video reply
 */
export async function likeVideoReply(replyId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      logger.error('[likeVideoReply] User not authenticated');
      return false;
    }

    logger.log('[likeVideoReply] Liking reply:', replyId);

    // Insert like record
    const { error: likeError } = await supabase
      .from('video_reply_likes')
      .insert({
        reply_id: replyId,
        user_id: user.id,
      });

    if (likeError) {
      // If already liked (unique constraint violation), ignore
      if (likeError.code === '23505') {
        logger.log('[likeVideoReply] Reply already liked');
        return true;
      }
      logger.error('[likeVideoReply] Error liking reply:', likeError);
      throw likeError;
    }

    // Increment like count using PostgreSQL function
    const { error: rpcError } = await supabase
      .rpc('increment_video_reply_like_count', { reply_id_param: replyId });

    if (rpcError) {
      logger.error('[likeVideoReply] Error incrementing like count:', rpcError);
      throw rpcError;
    }

    logger.log('[likeVideoReply] Reply liked successfully');

    // Send push notification to reply owner
    try {
      // Get reply details (owner and blip)
      const { data: replyData } = await supabase
        .from('video_replies')
        .select('replied_by, blip_id')
        .eq('id', replyId)
        .single();

      if (!replyData || replyData.replied_by === user.id) {
        // Don't send notification if liking own reply
        return true;
      }

      // Get blip owner to check if liker is the blip owner
      const { data: blipData } = await supabase
        .from('blips')
        .select('user_id')
        .eq('id', replyData.blip_id)
        .single();

      // Get liker's username
      const { data: likerData } = await supabase
        .from('users')
        .select('username')
        .eq('id', user.id)
        .single();

      if (blipData && likerData) {
        const isBlipOwner = blipData.user_id === user.id;
        await sendVideoReplyLikeNotification(
          replyData.replied_by,
          likerData.username,
          replyData.blip_id,
          replyId,
          isBlipOwner
        );
        logger.log('[likeVideoReply] Push notification sent to reply owner');
      }
    } catch (notifError) {
      // Don't fail the like if notification fails
      logger.error('[likeVideoReply] Failed to send push notification:', notifError);
    }

    return true;
  } catch (error) {
    logger.error('[likeVideoReply] Failed to like reply:', error);
    return false;
  }
}

/**
 * Unlike a video reply
 */
export async function unlikeVideoReply(replyId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      logger.error('[unlikeVideoReply] User not authenticated');
      return false;
    }

    logger.log('[unlikeVideoReply] Unliking reply:', replyId);

    // Delete like record
    const { error: unlikeError } = await supabase
      .from('video_reply_likes')
      .delete()
      .eq('reply_id', replyId)
      .eq('user_id', user.id);

    if (unlikeError) {
      logger.error('[unlikeVideoReply] Error unliking reply:', unlikeError);
      throw unlikeError;
    }

    // Decrement like count using PostgreSQL function
    const { error: rpcError } = await supabase
      .rpc('decrement_video_reply_like_count', { reply_id_param: replyId });

    if (rpcError) {
      logger.error('[unlikeVideoReply] Error decrementing like count:', rpcError);
      throw rpcError;
    }

    logger.log('[unlikeVideoReply] Reply unliked successfully');
    return true;
  } catch (error) {
    logger.error('[unlikeVideoReply] Failed to unlike reply:', error);
    return false;
  }
}

/**
 * Check if the current user has liked a video reply
 */
export async function checkIfUserHasLikedReply(replyId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return false;
    }

    const { data, error } = await supabase
      .from('video_reply_likes')
      .select('id')
      .eq('reply_id', replyId)
      .eq('user_id', user.id)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        // No rows returned - user hasn't liked this reply
        return false;
      }
      logger.error('[checkIfUserHasLikedReply] Error checking like status:', error);
      return false;
    }

    return !!data;
  } catch (error) {
    logger.error('[checkIfUserHasLikedReply] Failed to check like status:', error);
    return false;
  }
}

/**
 * Check if user can reply to a blip (2 replies per 24 hours limit)
 */
export async function canUserReplyToBlip(blipId: string, userId?: string): Promise<CanReplyResponse> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    const targetUserId = userId || user?.id;

    if (!targetUserId) {
      logger.error('[canUserReplyToBlip] User not authenticated');
      return { canReply: false, repliesInLast24Hours: 0, remainingReplies: 0 };
    }

    logger.log('[canUserReplyToBlip] Checking if user can reply to blip:', blipId);

    const { data, error } = await supabase
      .rpc('can_user_reply_to_blip', {
        blip_id_param: blipId,
        user_id_param: targetUserId,
      });

    if (error) {
      logger.error('[canUserReplyToBlip] Error checking reply eligibility:', error);
      throw error;
    }

    // Count current replies in last 24 hours
    const { data: recentReplies, error: countError } = await supabase
      .from('video_replies')
      .select('id', { count: 'exact' })
      .eq('blip_id', blipId)
      .eq('replied_by', targetUserId)
      .gte('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString());

    if (countError) {
      logger.error('[canUserReplyToBlip] Error counting recent replies:', countError);
      throw countError;
    }

    const repliesInLast24Hours = recentReplies?.length || 0;
    const canReply = data as boolean;
    const remainingReplies = canReply ? 2 - repliesInLast24Hours : 0;

    logger.log(`[canUserReplyToBlip] Can reply: ${canReply}, Remaining: ${remainingReplies}`);

    return {
      canReply,
      repliesInLast24Hours,
      remainingReplies,
    };
  } catch (error) {
    logger.error('[canUserReplyToBlip] Failed to check reply eligibility:', error);
    return { canReply: false, repliesInLast24Hours: 0, remainingReplies: 0 };
  }
}

/**
 * Get total number of video replies for a blip
 */
export async function getTotalReplyCount(blipId: string): Promise<number> {
  try {
    const { data, error } = await supabase
      .rpc('get_video_reply_count', { blip_id_param: blipId });

    if (error) {
      logger.error('[getTotalReplyCount] Error getting reply count:', error);
      throw error;
    }

    return (data as number) || 0;
  } catch (error) {
    logger.error('[getTotalReplyCount] Failed to get reply count:', error);
    return 0;
  }
}

/**
 * Get number of unread video replies for a blip
 */
export async function getUnreadReplyCount(blipId: string): Promise<number> {
  try {
    const { data, error } = await supabase
      .rpc('get_unread_reply_count', { blip_id_param: blipId });

    if (error) {
      logger.error('[getUnreadReplyCount] Error getting unread count:', error);
      throw error;
    }

    return (data as number) || 0;
  } catch (error) {
    logger.error('[getUnreadReplyCount] Failed to get unread count:', error);
    return 0;
  }
}
