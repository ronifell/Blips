import { supabase } from '../supabase';
import { AdminDrop, CreateAdminDropInput, UpdateAdminDropInput } from '../../types/admin-drop';
import { logger } from '../utils/logger';

/**
 * Create a new admin drop
 */
export async function createAdminDrop(input: CreateAdminDropInput): Promise<AdminDrop | null> {
  try {
    const { data, error } = await supabase
      .from('admin_drops')
      .insert({
        latitude: input.latitude,
        longitude: input.longitude,
        media_url: input.media_url || null,
        media_type: input.media_type || null,
        drop_type: input.drop_type || 'test',
        reward_amount: input.reward_amount || 0,
        title: input.title,
        description: input.description || null,
        icon_type: input.icon_type || 'coin',
        icon_url: input.icon_url || null,
        radius: input.radius || 100,
        view_limit: input.view_limit !== undefined ? input.view_limit : null,
        expires_at: input.expires_at || null,
      })
      .select()
      .single();

    if (error) {
      logger.error('Error creating admin drop:', error);
      throw error;
    }

    return data;
  } catch (error) {
    logger.error('Failed to create admin drop:', error);
    return null;
  }
}

/**
 * Get all active admin drops
 */
export async function getActiveAdminDrops(): Promise<AdminDrop[]> {
  try {
    const { data, error } = await supabase
      .from('admin_drops')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching active admin drops:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error('Failed to fetch active admin drops:', error);
    return [];
  }
}

/**
 * Get all admin drops (for admin view)
 */
export async function getAllAdminDrops(): Promise<AdminDrop[]> {
  try {
    const { data, error } = await supabase
      .from('admin_drops')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      logger.error('Error fetching all admin drops:', error);
      throw error;
    }

    return data || [];
  } catch (error) {
    logger.error('Failed to fetch all admin drops:', error);
    return [];
  }
}

/**
 * Get a single admin drop by ID
 */
export async function getAdminDropById(id: string): Promise<AdminDrop | null> {
  try {
    const { data, error } = await supabase
      .from('admin_drops')
      .select('*')
      .eq('id', id)
      .single();

    if (error) {
      logger.error('Error fetching admin drop:', error);
      throw error;
    }

    return data;
  } catch (error) {
    logger.error('Failed to fetch admin drop:', error);
    return null;
  }
}

/**
 * Update an admin drop
 */
export async function updateAdminDrop(
  id: string,
  updates: UpdateAdminDropInput
): Promise<AdminDrop | null> {
  try {
    const { data, error } = await supabase
      .from('admin_drops')
      .update(updates)
      .eq('id', id)
      .select()
      .single();

    if (error) {
      logger.error('Error updating admin drop:', error);
      throw error;
    }

    return data;
  } catch (error) {
    logger.error('Failed to update admin drop:', error);
    return null;
  }
}

/**
 * Delete an admin drop
 */
export async function deleteAdminDrop(id: string): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('admin_drops')
      .delete()
      .eq('id', id);

    if (error) {
      logger.error('Error deleting admin drop:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Failed to delete admin drop:', error);
    return false;
  }
}

/**
 * Toggle active status of an admin drop
 */
export async function toggleAdminDropActive(id: string, isActive: boolean): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('admin_drops')
      .update({ is_active: isActive })
      .eq('id', id);

    if (error) {
      logger.error('Error toggling admin drop active status:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Failed to toggle admin drop active status:', error);
    return false;
  }
}

/**
 * Get admin drops near a location (within specified radius in meters)
 * Filters out drops that have reached their view limit
 */
export async function getAdminDropsNearLocation(
  latitude: number,
  longitude: number,
  radiusInMeters: number = 1000
): Promise<AdminDrop[]> {
  try {
    // Simple bounding box calculation
    // 1 degree latitude ~ 111km
    // 1 degree longitude varies by latitude
    const latDelta = radiusInMeters / 111000;
    const lonDelta = radiusInMeters / (111000 * Math.cos(latitude * (Math.PI / 180)));

    const { data, error } = await supabase
      .from('admin_drops')
      .select('*')
      .eq('is_active', true)
      .gte('latitude', latitude - latDelta)
      .lte('latitude', latitude + latDelta)
      .gte('longitude', longitude - lonDelta)
      .lte('longitude', longitude + lonDelta);

    if (error) {
      logger.error('Error fetching nearby admin drops:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      return [];
    }

    // Get view counts for all drops in a single query
    const dropIds = data.map(drop => drop.id);
    const { data: viewCounts, error: viewError } = await supabase
      .from('admin_drop_views')
      .select('admin_drop_id')
      .in('admin_drop_id', dropIds);

    if (viewError) {
      logger.error('Error fetching view counts:', viewError);
      // Continue without filtering if view count fetch fails
      return data;
    }

    // Count views for each drop
    const viewCountMap: Record<string, number> = {};
    (viewCounts || []).forEach(view => {
      viewCountMap[view.admin_drop_id] = (viewCountMap[view.admin_drop_id] || 0) + 1;
    });

    // Filter out drops that have reached their view limit
    const availableDrops = data.filter(drop => {
      // If view_limit is null or undefined, drop is always available
      if (drop.view_limit === null || drop.view_limit === undefined) {
        return true;
      }

      // Get current view count for this drop
      const currentViews = viewCountMap[drop.id] || 0;

      // Drop is available if views haven't reached the limit
      return currentViews < drop.view_limit;
    });

    return availableDrops;
  } catch (error) {
    logger.error('Failed to fetch nearby admin drops:', error);
    return [];
  }
}

/**
 * Record that a user has viewed a drop
 */
export async function recordDropView(dropId: string, userId: string): Promise<boolean> {
  try {
    logger.log('🔍 [recordDropView] Starting view tracking for dropId:', dropId, 'userId:', userId);

    // Insert the view record
    logger.log('📝 [recordDropView] Inserting view record into admin_drop_views...');
    const { error: viewError } = await supabase
      .from('admin_drop_views')
      .insert({
        admin_drop_id: dropId,
        viewer_id: userId,
      });

    if (viewError) {
      // If it's a unique constraint violation, the user has already viewed this drop
      if (viewError.code === '23505') {
        logger.log('ℹ️ [recordDropView] User has already viewed this drop (unique constraint)');
        return false;
      }
      logger.error('❌ [recordDropView] Error recording drop view:', viewError);
      throw viewError;
    }

    logger.log('✅ [recordDropView] View record inserted successfully');

    // Increment the views_count on the drop
    // First get current count
    logger.log('📊 [recordDropView] Fetching current views_count...');
    const { data: currentDrop, error: fetchError } = await supabase
      .from('admin_drops')
      .select('views_count')
      .eq('id', dropId)
      .single();

    if (fetchError) {
      logger.error('❌ [recordDropView] Error fetching current drop:', fetchError);
    }

    const currentCount = currentDrop?.views_count || 0;
    const newCount = currentCount + 1;
    logger.log(`📈 [recordDropView] Current count: ${currentCount}, New count: ${newCount}`);

    logger.log('💾 [recordDropView] Updating views_count in admin_drops table...');
    const { error: updateError } = await supabase
      .from('admin_drops')
      .update({ views_count: newCount })
      .eq('id', dropId);

    if (updateError) {
      logger.error('❌ [recordDropView] Error incrementing view count:', updateError);
      // Don't throw here - the view was still recorded
      return false;
    }

    logger.log('✅ [recordDropView] View count updated successfully from', currentCount, 'to', newCount);
    return true;
  } catch (error) {
    logger.error('❌ [recordDropView] Failed to record drop view:', error);
    return false;
  }
}

/**
 * Check if a user has viewed a specific drop
 */
export async function hasUserViewedDrop(dropId: string, userId: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from('admin_drop_views')
      .select('id')
      .eq('admin_drop_id', dropId)
      .eq('viewer_id', userId)
      .single();

    if (error) {
      if (error.code === 'PGRST116') {
        // No rows returned - user hasn't viewed this drop
        return false;
      }
      logger.error('Error checking if user viewed drop:', error);
      return false;
    }

    return !!data;
  } catch (error) {
    logger.error('Failed to check if user viewed drop:', error);
    return false;
  }
}

/**
 * Increment the view count for a drop
 */
export async function incrementDropViewCount(dropId: string): Promise<boolean> {
  try {
    // Get current view count
    const { data: drop } = await supabase
      .from('admin_drops')
      .select('views_count')
      .eq('id', dropId)
      .single();

    if (!drop) {
      logger.error('Drop not found for incrementing view count');
      return false;
    }

    // Increment the count
    const { error } = await supabase
      .from('admin_drops')
      .update({ views_count: (drop.views_count || 0) + 1 })
      .eq('id', dropId);

    if (error) {
      logger.error('Error incrementing drop view count:', error);
      throw error;
    }

    return true;
  } catch (error) {
    logger.error('Failed to increment drop view count:', error);
    return false;
  }
}
