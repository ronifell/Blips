import { supabase } from '../supabase';
import { logger } from '../utils/logger';

/**
 * Upload video to Supabase storage
 * @param uri - Local file URI
 * @param fileName - Desired file name
 * @returns Public URL of uploaded video or null on error
 */
export async function uploadVideo(uri: string, fileName: string): Promise<string | null> {
  try {
    logger.log('📹 Uploading video:', fileName);

    // TODO: Implement actual video upload to Supabase storage
    // For now, return null as a placeholder
    logger.warn('⚠️ Video upload not yet implemented');
    return null;
  } catch (error) {
    logger.error('❌ Error uploading video:', error);
    return null;
  }
}

/**
 * Upload image to Supabase storage
 * @param uri - Local file URI
 * @param fileName - Desired file name
 * @returns Public URL of uploaded image or null on error
 */
export async function uploadImage(uri: string, fileName: string): Promise<string | null> {
  try {
    logger.log('📷 Uploading image:', fileName);

    // TODO: Implement actual image upload to Supabase storage
    // For now, return null as a placeholder
    logger.warn('⚠️ Image upload not yet implemented');
    return null;
  } catch (error) {
    logger.error('❌ Error uploading image:', error);
    return null;
  }
}
