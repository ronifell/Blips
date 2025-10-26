import { supabase } from '../supabase';
import { logger } from '../utils/logger';
import { sendBlipCommentNotification, sendCommentReplyNotification, sendCommentLikeNotification, sendOwnerEngagedNotification } from './notifications';

export interface BlipComment {
  id: string;
  blip_id: string;
  user_id: string;
  parent_comment_id: string | null;
  content: string;
  is_owner_engaged: boolean;
  created_at: string;
  updated_at: string;
  // Joined data
  user?: {
    username: string;
    avatar_url: string | null;
  };
  likes_count?: number;
  is_liked?: boolean;
  replies?: BlipComment[];
}

export interface CreateCommentInput {
  blip_id: string;
  content: string;
  parent_comment_id?: string;
}

export type CommentFilter = 'recent' | 'most_liked' | 'owner_engaged';

/**
 * Create a new comment on a blip
 */
export async function createComment(input: CreateCommentInput): Promise<BlipComment | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { data, error } = await supabase
      .from('blip_comments')
      .insert([
        {
          blip_id: input.blip_id,
          user_id: user.id,
          parent_comment_id: input.parent_comment_id || null,
          content: input.content,
        },
      ])
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        )
      `)
      .single();

    if (error) {
      logger.error('Error creating comment:', error);
      throw error;
    }

    // Get the blip owner for notifications and owner-engaged logic
    const { data: blip } = await supabase
      .from('blips')
      .select('user_id')
      .eq('id', input.blip_id)
      .single();

    // Get commenter's username for notifications
    const { data: commenterData } = await supabase
      .from('users')
      .select('username')
      .eq('id', user.id)
      .single();

    const commenterUsername = commenterData?.username || 'Someone';

    // Handle replies
    if (input.parent_comment_id) {
      // Get the parent comment to find its author and engagement status
      const { data: parentComment } = await supabase
        .from('blip_comments')
        .select('user_id, is_owner_engaged')
        .eq('id', input.parent_comment_id)
        .single();

      // Check if this reply is from the blip owner
      const isOwnerReplying = blip && blip.user_id === user.id;

      // Send notification to the parent comment author (if not replying to own comment)
      if (parentComment && parentComment.user_id !== user.id) {
        try {
          // If owner is replying and this is the first owner engagement, send consolidated notification
          if (isOwnerReplying && !parentComment.is_owner_engaged) {
            // Check if owner has also liked this comment
            const { data: ownerLike } = await supabase
              .from('blip_comment_likes')
              .select('id')
              .eq('comment_id', input.parent_comment_id)
              .eq('user_id', user.id)
              .maybeSingle();

            // Get blip owner username
            const { data: ownerData } = await supabase
              .from('users')
              .select('username')
              .eq('id', user.id)
              .single();

            const actionType = ownerLike ? 'liked_and_replied' : 'replied';

            // Create database record for notification
            await createOwnerEngagedNotificationRecord(
              parentComment.user_id,
              input.blip_id,
              input.parent_comment_id,
              user.id,
              actionType
            );

            // Send push notification
            await sendOwnerEngagedNotification(
              parentComment.user_id,
              ownerData?.username || commenterUsername,
              input.blip_id,
              input.parent_comment_id,
              actionType
            );
            logger.log('Sent owner-engaged notification (reply)');
          } else if (!isOwnerReplying) {
            // Not the owner, send regular reply notification
            await sendCommentReplyNotification(
              parentComment.user_id,
              commenterUsername,
              input.blip_id,
              data.id
            );
            logger.log('Sent comment reply notification');
          }
        } catch (error) {
          logger.error('Error sending reply notification:', error);
          // Don't throw - notification failure shouldn't break comment creation
        }
      }
    } else {
      // Top-level comment - notify blip owner (if not commenting on own blip)
      if (blip && blip.user_id !== user.id) {
        try {
          await sendBlipCommentNotification(
            blip.user_id,
            commenterUsername,
            input.blip_id,
            data.id,
            user.id // Pass commenter's ID to check for personalized blip
          );
          logger.log('Sent blip comment notification');
        } catch (error) {
          logger.error('Error sending blip comment notification:', error);
          // Don't throw - notification failure shouldn't break comment creation
        }
      }
    }

    return data as BlipComment;
  } catch (error) {
    logger.error('Error in createComment:', error);
    throw error;
  }
}

/**
 * Get comments for a blip with optional filtering
 */
export async function getBlipComments(
  blipId: string,
  filter: CommentFilter = 'recent'
): Promise<BlipComment[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    // Base query for top-level comments only
    let query = supabase
      .from('blip_comments')
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        )
      `)
      .eq('blip_id', blipId)
      .is('parent_comment_id', null);

    // Apply filtering
    switch (filter) {
      case 'recent':
        query = query.order('created_at', { ascending: false });
        break;
      case 'most_liked':
        // We'll count likes in a subquery
        break;
      case 'owner_engaged':
        query = query.eq('is_owner_engaged', true).order('created_at', { ascending: false });
        break;
    }

    const { data: comments, error } = await query;

    if (error) {
      logger.error('Error fetching comments:', error);
      throw error;
    }

    if (!comments) return [];

    // OPTIMIZED: Fetch ALL replies for all comments in a single query (instead of N queries)
    const commentIds = comments.map((c) => c.id);
    const { data: allReplies } = await supabase
      .from('blip_comments')
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        )
      `)
      .in('parent_comment_id', commentIds)
      .order('created_at', { ascending: true });

    // Group replies by parent comment ID
    const repliesByParent = (allReplies || []).reduce((acc, reply) => {
      if (!acc[reply.parent_comment_id]) {
        acc[reply.parent_comment_id] = [];
      }
      acc[reply.parent_comment_id].push(reply);
      return acc;
    }, {} as Record<string, any[]>);

    // Attach replies to comments
    const commentsWithReplies = comments.map((comment) => ({
      ...comment,
      replies: repliesByParent[comment.id] || [],
    }));

    // OPTIMIZED: Fetch ALL like counts for all comments+replies in a single query
    const allCommentIds = [
      ...commentIds,
      ...(allReplies || []).map((r) => r.id),
    ];

    // Fetch like counts for all comments in batch
    const { data: allLikeCounts } = await supabase
      .from('blip_comment_likes')
      .select('comment_id')
      .in('comment_id', allCommentIds);

    // Count likes per comment
    const likeCountMap = (allLikeCounts || []).reduce((acc, like) => {
      acc[like.comment_id] = (acc[like.comment_id] || 0) + 1;
      return acc;
    }, {} as Record<string, number>);

    // OPTIMIZED: Fetch ALL user likes in a single query (if user is logged in)
    let userLikesSet = new Set<string>();
    if (user) {
      const { data: userLikes } = await supabase
        .from('blip_comment_likes')
        .select('comment_id')
        .in('comment_id', allCommentIds)
        .eq('user_id', user.id);

      userLikesSet = new Set((userLikes || []).map((l) => l.comment_id));
    }

    // Attach like counts and user like status to comments and replies
    const enrichedComments = commentsWithReplies.map((comment) => {
      const enrichedReplies = (comment.replies || []).map((reply: any) => ({
        ...reply,
        likes_count: likeCountMap[reply.id] || 0,
        is_liked: userLikesSet.has(reply.id),
      }));

      return {
        ...comment,
        likes_count: likeCountMap[comment.id] || 0,
        is_liked: userLikesSet.has(comment.id),
        replies: enrichedReplies,
      };
    });

    // Sort by most liked if that filter was selected
    if (filter === 'most_liked') {
      enrichedComments.sort((a, b) => (b.likes_count || 0) - (a.likes_count || 0));
    }

    return enrichedComments as BlipComment[];
  } catch (error) {
    logger.error('Error in getBlipComments:', error);
    return [];
  }
}

/**
 * Get a user's owner-engaged threads (for remote access)
 * Returns top-level comments where the user commented and the owner engaged
 */
export async function getUserOwnerEngagedThreads(userId: string): Promise<BlipComment[]> {
  try {
    const { data: comments, error } = await supabase
      .from('blip_comments')
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        ),
        blip:blips!blip_comments_blip_id_fkey (
          id,
          thumbnail_url,
          latitude,
          longitude,
          user_id
        )
      `)
      .eq('user_id', userId)
      .eq('is_owner_engaged', true)
      .is('parent_comment_id', null)
      .order('updated_at', { ascending: false });

    if (error) {
      logger.error('Error fetching owner-engaged threads:', error);
      throw error;
    }

    return (comments || []) as BlipComment[];
  } catch (error) {
    logger.error('Error in getUserOwnerEngagedThreads:', error);
    return [];
  }
}

/**
 * Get a specific comment thread (for remote access)
 */
export async function getCommentThread(commentId: string): Promise<BlipComment | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    const { data: comment, error } = await supabase
      .from('blip_comments')
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        ),
        blip:blips!blip_comments_blip_id_fkey (
          id,
          thumbnail_url,
          latitude,
          longitude,
          user_id,
          user:users!blips_user_id_fkey (
            username
          )
        )
      `)
      .eq('id', commentId)
      .single();

    if (error) {
      logger.error('Error fetching comment thread:', error);
      throw error;
    }

    // Fetch all replies in the thread
    const { data: replies } = await supabase
      .from('blip_comments')
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        )
      `)
      .eq('parent_comment_id', commentId)
      .order('created_at', { ascending: true });

    // Fetch like counts
    const { count: likesCount } = await supabase
      .from('blip_comment_likes')
      .select('*', { count: 'exact', head: true })
      .eq('comment_id', commentId);

    let isLiked = false;
    if (user) {
      const { data: userLike } = await supabase
        .from('blip_comment_likes')
        .select('id')
        .eq('comment_id', commentId)
        .eq('user_id', user.id)
        .maybeSingle();

      isLiked = !!userLike;
    }

    // Enrich replies with like data
    const enrichedReplies = await Promise.all(
      (replies || []).map(async (reply) => {
        const { count: replyLikesCount } = await supabase
          .from('blip_comment_likes')
          .select('*', { count: 'exact', head: true })
          .eq('comment_id', reply.id);

        let isReplyLiked = false;
        if (user) {
          const { data: userReplyLike } = await supabase
            .from('blip_comment_likes')
            .select('id')
            .eq('comment_id', reply.id)
            .eq('user_id', user.id)
            .maybeSingle();

          isReplyLiked = !!userReplyLike;
        }

        return {
          ...reply,
          likes_count: replyLikesCount || 0,
          is_liked: isReplyLiked,
        };
      })
    );

    return {
      ...comment,
      likes_count: likesCount || 0,
      is_liked: isLiked,
      replies: enrichedReplies,
    } as BlipComment;
  } catch (error) {
    logger.error('Error in getCommentThread:', error);
    return null;
  }
}

/**
 * Toggle like on a comment
 */
export async function toggleCommentLike(commentId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Check if user already liked this comment
    const { data: existingLike } = await supabase
      .from('blip_comment_likes')
      .select('id')
      .eq('comment_id', commentId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (existingLike) {
      // Unlike
      const { error: deleteError } = await supabase
        .from('blip_comment_likes')
        .delete()
        .eq('comment_id', commentId)
        .eq('user_id', user.id);

      if (deleteError) {
        logger.error('Error deleting like:', deleteError);
        throw deleteError;
      }

      return false; // Unliked
    } else {
      // Like
      const { error: insertError } = await supabase
        .from('blip_comment_likes')
        .insert([
          {
            comment_id: commentId,
            user_id: user.id,
          },
        ]);

      if (insertError) {
        logger.error('Error inserting like:', insertError);
        throw insertError;
      }

      // Send notification to comment owner
      try {
        // Get comment details including owner-engaged status and top-level comment ID
        const { data: commentData } = await supabase
          .from('blip_comments')
          .select('user_id, blip_id, is_owner_engaged, parent_comment_id')
          .eq('id', commentId)
          .single();

        // Get liker's username
        const { data: likerData } = await supabase
          .from('users')
          .select('username')
          .eq('id', user.id)
          .single();

        // Don't send notification if liking own comment
        if (commentData && commentData.user_id !== user.id && likerData) {
          // Get blip owner to check if liker is the owner
          const { data: blipData } = await supabase
            .from('blips')
            .select('user_id')
            .eq('id', commentData.blip_id)
            .single();

          const isOwnerLiking = blipData && blipData.user_id === user.id;

          // For top-level comments: check is_owner_engaged directly
          // For replies: we need to find the top-level parent and check its is_owner_engaged
          let topLevelCommentId = commentId;
          let topLevelIsOwnerEngaged = commentData.is_owner_engaged;

          if (commentData.parent_comment_id) {
            // This is a reply, find the top-level comment
            const { data: topLevelComment } = await supabase
              .from('blip_comments')
              .select('id, is_owner_engaged')
              .eq('id', commentData.parent_comment_id)
              .single();

            if (topLevelComment) {
              topLevelCommentId = topLevelComment.id;
              topLevelIsOwnerEngaged = topLevelComment.is_owner_engaged;
            }
          }

          // If owner is liking and this is the first owner engagement, send consolidated notification
          if (isOwnerLiking && !topLevelIsOwnerEngaged) {
            // Check if owner has also replied to this comment thread
            const { data: ownerReply } = await supabase
              .from('blip_comments')
              .select('id')
              .eq('parent_comment_id', topLevelCommentId)
              .eq('user_id', user.id)
              .maybeSingle();

            const actionType = ownerReply ? 'liked_and_replied' : 'liked';

            // Create database record for notification
            await createOwnerEngagedNotificationRecord(
              commentData.user_id,
              commentData.blip_id,
              topLevelCommentId,
              user.id,
              actionType
            );

            // Send push notification
            await sendOwnerEngagedNotification(
              commentData.user_id,
              likerData.username,
              commentData.blip_id,
              topLevelCommentId,
              actionType
            );
            logger.log('Sent owner-engaged notification (like)');
          } else if (!isOwnerLiking) {
            // Not the owner, send regular like notification
            await sendCommentLikeNotification(
              commentData.user_id,
              likerData.username,
              commentData.blip_id,
              commentId
            );
          }
        }
      } catch (error) {
        logger.error('Error sending comment like notification:', error);
        // Don't throw - notification failure shouldn't break the like
      }

      return true; // Liked
    }
  } catch (error) {
    logger.error('Error in toggleCommentLike:', error);
    throw error;
  }
}

/**
 * Delete a comment (and all its replies)
 * Can be deleted by: comment owner OR blip owner
 */
export async function deleteComment(commentId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    // Get the comment details to check blip ownership
    const { data: comment } = await supabase
      .from('blip_comments')
      .select('id, user_id, blip_id')
      .eq('id', commentId)
      .single();

    if (!comment) {
      throw new Error('Comment not found');
    }

    // Check if user is the comment owner
    const isCommentOwner = comment.user_id === user.id;

    // Check if user is the blip owner
    const { data: blip } = await supabase
      .from('blips')
      .select('user_id')
      .eq('id', comment.blip_id)
      .single();

    const isBlipOwner = blip && blip.user_id === user.id;

    // Only allow deletion if user is comment owner OR blip owner
    if (!isCommentOwner && !isBlipOwner) {
      throw new Error('Not authorized to delete this comment');
    }

    // Delete the comment (no user_id filter so blip owner can delete)
    const { error } = await supabase
      .from('blip_comments')
      .delete()
      .eq('id', commentId);

    if (error) {
      logger.error('Error deleting comment:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Error in deleteComment:', error);
    return false;
  }
}

/**
 * Create an owner-engaged notification record in the database
 */
async function createOwnerEngagedNotificationRecord(
  userId: string, // Comment author
  blipId: string,
  commentId: string, // Top-level comment ID
  ownerId: string, // Blip owner
  actionType: 'liked' | 'replied' | 'liked_and_replied'
): Promise<void> {
  try {
    await supabase
      .from('owner_engaged_notifications')
      .insert({
        user_id: userId,
        blip_id: blipId,
        comment_id: commentId,
        owner_id: ownerId,
        action_type: actionType,
      });
    logger.log('Created owner-engaged notification record');
  } catch (error: any) {
    // Ignore duplicate key errors (UNIQUE constraint violation)
    if (error?.code !== '23505') {
      logger.error('Error creating owner-engaged notification record:', error);
    }
  }
}

/**
 * Check if user can comment remotely on a blip (owner-engaged)
 */
export async function canCommentRemotely(blipId: string, userId: string): Promise<boolean> {
  try {
    const { data: comments, error } = await supabase
      .from('blip_comments')
      .select('id')
      .eq('blip_id', blipId)
      .eq('user_id', userId)
      .eq('is_owner_engaged', true)
      .is('parent_comment_id', null)
      .limit(1);

    if (error) {
      logger.error('Error checking remote comment ability:', error);
      return false;
    }

    return (comments && comments.length > 0) || false;
  } catch (error) {
    logger.error('Error in canCommentRemotely:', error);
    return false;
  }
}

/**
 * Get the count of top-level comments on a blip (excluding replies)
 */
export async function getBlipCommentCount(blipId: string): Promise<number> {
  try {
    const { count, error } = await supabase
      .from('blip_comments')
      .select('*', { count: 'exact', head: true })
      .eq('blip_id', blipId)
      .is('parent_comment_id', null);

    if (error) {
      logger.error('Error fetching comment count:', error);
      return 0;
    }

    return count || 0;
  } catch (error) {
    logger.error('Error in getBlipCommentCount:', error);
    return 0;
  }
}
