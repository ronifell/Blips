import { supabase } from '../supabase';
import { logger } from '../utils/logger';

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
 * OPTIMIZED: Get comments for a blip with batched queries
 *
 * BEFORE: O(N * M) queries where N = comments, M = avg replies per comment
 * AFTER: O(1) - Fixed 4-5 queries regardless of comment count
 */
export async function getBlipComments(
  blipId: string,
  filter: CommentFilter = 'recent'
): Promise<BlipComment[]> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    // STEP 1: Fetch ALL comments (both top-level and replies) in ONE query
    const { data: allComments, error } = await supabase
      .from('blip_comments')
      .select(`
        *,
        user:users!blip_comments_user_id_fkey (
          username,
          avatar_url
        )
      `)
      .eq('blip_id', blipId)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching comments:', error);
      throw error;
    }

    if (!allComments || allComments.length === 0) return [];

    // Separate top-level comments and replies
    const topLevelComments = allComments.filter(c => !c.parent_comment_id);
    const repliesMap = new Map<string, BlipComment[]>();

    allComments
      .filter(c => c.parent_comment_id)
      .forEach(reply => {
        const parentId = reply.parent_comment_id!;
        if (!repliesMap.has(parentId)) {
          repliesMap.set(parentId, []);
        }
        repliesMap.get(parentId)!.push(reply as BlipComment);
      });

    // STEP 2: Batch fetch ALL like counts in ONE query
    const allCommentIds = allComments.map(c => c.id);
    const { data: allLikes } = await supabase
      .from('blip_comment_likes')
      .select('comment_id')
      .in('comment_id', allCommentIds);

    // Count likes per comment
    const likeCounts = new Map<string, number>();
    allLikes?.forEach(like => {
      likeCounts.set(like.comment_id, (likeCounts.get(like.comment_id) || 0) + 1);
    });

    // STEP 3: If user is logged in, fetch user's likes in ONE query
    let userLikes = new Set<string>();
    if (user) {
      const { data: userLikesData } = await supabase
        .from('blip_comment_likes')
        .select('comment_id')
        .in('comment_id', allCommentIds)
        .eq('user_id', user.id);

      userLikes = new Set(userLikesData?.map(l => l.comment_id) || []);
    }

    // STEP 4: Enrich all comments with like data
    const enrichComment = (comment: any): BlipComment => ({
      ...comment,
      likes_count: likeCounts.get(comment.id) || 0,
      is_liked: userLikes.has(comment.id),
      replies: (repliesMap.get(comment.id) || [])
        .map(enrichComment)
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()),
    });

    let enrichedTopLevel = topLevelComments.map(enrichComment);

    // Apply filtering
    switch (filter) {
      case 'owner_engaged':
        enrichedTopLevel = enrichedTopLevel
          .filter(c => c.is_owner_engaged)
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
      case 'most_liked':
        enrichedTopLevel = enrichedTopLevel
          .sort((a, b) => (b.likes_count || 0) - (a.likes_count || 0));
        break;
      case 'recent':
      default:
        enrichedTopLevel = enrichedTopLevel
          .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
        break;
    }

    logger.log(`✅ Fetched ${allComments.length} total comments with 4 queries (batched)`);
    return enrichedTopLevel;
  } catch (error) {
    logger.error('Error in getBlipComments:', error);
    return [];
  }
}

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

    return data as BlipComment;
  } catch (error) {
    logger.error('Error in createComment:', error);
    throw error;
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

      return true; // Liked
    }
  } catch (error) {
    logger.error('Error in toggleCommentLike:', error);
    throw error;
  }
}

/**
 * Delete a comment (and all its replies via CASCADE)
 */
export async function deleteComment(commentId: string): Promise<boolean> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { error } = await supabase
      .from('blip_comments')
      .delete()
      .eq('id', commentId)
      .eq('user_id', user.id); // Only owner can delete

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
