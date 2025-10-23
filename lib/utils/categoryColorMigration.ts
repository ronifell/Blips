/**
 * Category Color Migration Utility
 *
 * This utility helps migrate existing categories from pastel colors
 * to the new professional color palette.
 *
 * Usage:
 * - Can be run as a one-time migration script
 * - Or automatically convert colors on-the-fly when categories are loaded
 */

import { supabase } from '../supabase';
import { migratePastelToProColor, CATEGORY_COLORS } from '../constants/categoryColors';
import { logger } from './logger';

/**
 * Migrate all user categories from pastel to professional colors
 */
export async function migrateUserCategoryColors(userId: string): Promise<void> {
  try {
    logger.log(`Starting category color migration for user ${userId}`);

    // Fetch all categories for the user
    const { data: categories, error } = await supabase
      .from('categories')
      .select('*')
      .eq('user_id', userId);

    if (error) {
      logger.error('Error fetching categories for migration:', error);
      return;
    }

    if (!categories || categories.length === 0) {
      logger.log('No categories to migrate');
      return;
    }

    // Update each category with the new professional color
    const updatePromises = categories.map(async (category) => {
      const newColor = migratePastelToProColor(category.color);

      // Only update if the color actually changed
      if (newColor !== category.color) {
        const { error: updateError } = await supabase
          .from('categories')
          .update({ color: newColor })
          .eq('id', category.id);

        if (updateError) {
          logger.error(`Error updating category ${category.id}:`, updateError);
        } else {
          logger.log(`Migrated category "${category.name}" from ${category.color} to ${newColor}`);
        }
      }
    });

    await Promise.all(updatePromises);
    logger.log(`Migration complete for user ${userId}`);
  } catch (error) {
    logger.error('Error during category color migration:', error);
  }
}

/**
 * Convert a single category color if it's a pastel color
 */
export function convertCategoryColorIfPastel(color: string): string {
  // List of old pastel colors
  const pastelColors = [
    '#2DD4BF', '#FF6B9D', '#FFA06B', '#9B59B6', '#3498DB',
    '#E74C3C', '#F1C40F', '#2ECC71', '#FF5722', '#795548',
    '#607D8B', '#00BCD4', '#009688', '#4CAF50', '#8BC34A',
    '#CDDC39', '#FFEB3B', '#FFC107', '#FF9800', '#E91E63',
    '#673AB7', '#3F51B5', '#2196F3', '#03A9F4'
  ];

  if (pastelColors.includes(color)) {
    return migratePastelToProColor(color);
  }

  return color;
}

/**
 * Check if a color is from the new professional palette
 */
export function isProfessionalColor(color: string): boolean {
  return CATEGORY_COLORS.some(scheme => scheme.primary === color);
}
