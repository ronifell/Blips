import { supabase } from '../supabase';
import { Blip, BlipWithDistance, CreateBlipInput, UpdateBlipInput } from '../types/database';
import { sendBlipLikeNotification } from './notifications';

/**
 * Retry a function with exponential backoff
 */
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number = 3,
  initialDelay: number = 1000
): Promise<T> {
  let lastError: any;

  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      // Don't retry on auth errors
      if ((error as any)?.code === 'PGRST301' || (error as any)?.message?.includes('JWT')) {
        throw error;
      }

      if (i < maxRetries - 1) {
        const delay = initialDelay * Math.pow(2, i);
        console.log(`⚠️ Retry attempt ${i + 1}/${maxRetries} after ${delay}ms`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  throw lastError;
}

/**
 * Create a new blip in the database
 */
export async function createBlip(input: CreateBlipInput): Promise<Blip | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      throw new Error('User not authenticated');
    }

    const { data, error } = await supabase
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
        },
      ])
      .select()
      .single();

    if (error) {
      console.error('Error creating blip:', error);
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Error in createBlip:', error);
    throw error;
  }
}

/**
 * Get nearby blips within a radius (default 10000 meters / ~6 miles to show all nearby blips)
 */
export async function getNearbyBlips(
  latitude: number,
  longitude: number,
  radiusMeters: number = 10000
): Promise<BlipWithDistance[]> {
  try {
    console.log('Fetching nearby blips:', { latitude, longitude, radiusMeters });

    const { data, error } = await retryWithBackoff(async () => {
      const result = await supabase.rpc('get_nearby_blips', {
        user_lat: latitude,
        user_lng: longitude,
        radius_meters: radiusMeters,
      });

      if (result.error) {
        throw result.error;
      }

      return result;
    });

    if (error) {
      console.error('Error fetching nearby blips:', error);
      throw error;
    }

    console.log('RPC returned blips:', data?.length || 0);
    const blips = data || [];

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();

    if (user && blips.length > 0) {
      // Get all blip IDs
      const blipIds = blips.map(b => b.id);

      // Check which blips the user has viewed
      try {
        const { data: viewedBlips } = await supabase
          .from('blip_views')
          .select('blip_id')
          .eq('viewer_id', user.id)
          .in('blip_id', blipIds);

        const viewedBlipIds = new Set(viewedBlips?.map(v => v.blip_id) || []);

        // Add has_viewed flag to each blip
        return blips.map(blip => ({
          ...blip,
          has_viewed: viewedBlipIds.has(blip.id),
        }));
      } catch (viewError) {
        console.error('Error checking viewed blips:', viewError);
        // Return blips without has_viewed flag on view error
        return blips.map(blip => ({
          ...blip,
          has_viewed: false,
        }));
      }
    }

    // Return blips with has_viewed flag set to false
    return blips.map(blip => ({
      ...blip,
      has_viewed: false,
    }));
  } catch (error) {
    console.error('❌ CRITICAL Error in getNearbyBlips:', error);
    // Return empty array but log the error so calling code knows something failed
    // Calling code should check console logs for empty results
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
      console.error('Error fetching blip:', error);
      return null;
    }

    return data;
  } catch (error) {
    console.error('Error in getBlipById:', error);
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
      console.error('Error updating blip:', error);
      throw error;
    }

    return data;
  } catch (error) {
    console.error('Error in updateBlip:', error);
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
      console.error('Error deleting blip:', error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error in deleteBlip:', error);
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
        console.log('User already viewed this blip');
        return;
      }
      console.error('Error inserting view:', insertError);
      return;
    }

    // Only increment if this is a new view
    const { error: rpcError } = await supabase.rpc('increment', {
      row_id: blipId,
      table_name: 'blips',
      column_name: 'views_count',
    });

    if (rpcError) {
      console.error('Error calling increment RPC:', rpcError);
    }
  } catch (error) {
    console.error('Error incrementing blip views:', error);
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

    const { data, error } = await supabase
      .from('blips')
      .select('*')
      .eq('user_id', targetUserId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching user blips:', error);
      return [];
    }

    return data || [];
  } catch (error) {
    console.error('Error in getUserBlips:', error);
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
        console.error('Error deleting like:', deleteError);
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
        console.error('Error inserting like:', insertError);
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
            blipId
          );
        }
      } catch (notifError) {
        console.error('Error sending notification:', notifError);
        // Don't fail the like if notification fails
      }

      return true;
    }
  } catch (error) {
    console.error('Error toggling like:', error);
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
      console.error('Error fetching like count:', countError);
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
    console.error('Error in getBlipLikes:', error);
    return { count: 0, isLiked: false };
  }
}
