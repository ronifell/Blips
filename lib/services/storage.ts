import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../supabase';
import { decode } from 'base64-arraybuffer';
import { logger } from '../utils/logger';

// Lazy-load video utilities to avoid loading native modules in Expo Go
// when they're not needed (e.g., for profile image uploads)
const getVideoUtils = async () => {
  const videoModule = await import('../utils/video');
  return videoModule;
};

const MAX_VIDEO_SIZE_MB = 100;
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

/**
 * Sleep utility for retry delays
 */
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Upload a video file to Supabase Storage with compression and thumbnail generation
 * @param videoUri - Local URI of the video file
 * @param userId - User ID for organizing files
 * @returns Object containing video URL, thumbnail URL, and file path
 */
export async function uploadVideo(
  videoUri: string,
  userId: string
): Promise<{ videoUrl: string; thumbnailUrl: string; filePath: string }> {
  let compressedUri: string | null = null;

  try {
    logger.log('Starting video upload process:', videoUri);

    // Lazy-load video utilities
    const { validateVideoSize, compressVideo, processVideoThumbnail } = await getVideoUtils();

    // Step 1: Validate video size
    const validation = await validateVideoSize(videoUri, MAX_VIDEO_SIZE_MB);
    if (!validation.isValid) {
      throw new Error(validation.error || 'Video validation failed');
    }
    logger.log(`Video size validated: ${validation.sizeMB.toFixed(2)} MB`);

    // Step 2: Compress video (with fallback if compression fails)
    logger.log('Compressing video...');
    try {
      compressedUri = await compressVideo(videoUri, 2.5);
      logger.log('Video compression completed');
    } catch (compressionError) {
      logger.warn('Video compression failed, using original video:', compressionError);
      // Use original video if compression fails
      compressedUri = videoUri;
    }

    // Step 3: Generate unique filename
    const timestamp = Date.now();
    const fileName = `${userId}/${timestamp}`;
    const fullFileName = `${fileName}.mp4`;

    // Step 4: Upload compressed video with retries
    let videoUrl: string | null = null;
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        logger.log(`Upload attempt ${attempt}/${MAX_RETRIES}`);

        // Read the compressed file as base64
        const base64 = await FileSystem.readAsStringAsync(compressedUri, {
          encoding: 'base64',
        });

        logger.log('Compressed video read as base64, length:', base64.length);

        // Decode base64 to arraybuffer
        const arrayBuffer = decode(base64);

        // Upload to Supabase Storage
        const { data, error } = await supabase.storage
          .from('blip-videos')
          .upload(fullFileName, arrayBuffer, {
            contentType: 'video/mp4',
            upsert: false,
          });

        if (error) {
          throw new Error(`Failed to upload video: ${error.message}`);
        }

        logger.log('Video uploaded successfully:', data);

        // Get public URL
        const { data: urlData } = supabase.storage
          .from('blip-videos')
          .getPublicUrl(fullFileName);

        videoUrl = urlData.publicUrl;
        logger.log('Video public URL:', videoUrl);
        break; // Success, exit retry loop
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown upload error');
        logger.error(`Upload attempt ${attempt} failed:`, lastError.message);

        if (attempt < MAX_RETRIES) {
          const delay = RETRY_DELAY_MS * attempt;
          logger.log(`Retrying in ${delay}ms...`);
          await sleep(delay);
        }
      }
    }

    if (!videoUrl) {
      throw lastError || new Error('Video upload failed after all retries');
    }

    // Step 5: Generate and upload thumbnail
    logger.log('Generating and uploading thumbnail...');
    let thumbnailUrl: string;

    try {
      thumbnailUrl = await processVideoThumbnail(
        compressedUri,
        userId,
        timestamp.toString(),
        1000 // Extract frame at 1 second
      );
      logger.log('Thumbnail uploaded successfully:', thumbnailUrl);
    } catch (thumbnailError) {
      logger.error('Thumbnail generation failed:', thumbnailError);
      // If thumbnail fails, use a placeholder or empty string
      // Don't fail the entire upload for thumbnail issues
      thumbnailUrl = '';
    }

    // Step 6: Clean up compressed video file (only if it was compressed, not original)
    if (compressedUri && compressedUri !== videoUri) {
      try {
        await FileSystem.deleteAsync(compressedUri, { idempotent: true });
        logger.log('Temporary compressed video deleted');
      } catch (cleanupError) {
        logger.warn('Failed to delete temporary compressed video:', cleanupError);
        // Non-critical error, don't throw
      }
    }

    return {
      videoUrl,
      thumbnailUrl,
      filePath: fullFileName, // Return file path for potential future use with signed URLs
    };
  } catch (error) {
    logger.error('Error in uploadVideo:', error);

    // Clean up compressed video if it exists (only if it was compressed, not original)
    if (compressedUri && compressedUri !== videoUri) {
      try {
        await FileSystem.deleteAsync(compressedUri, { idempotent: true });
      } catch (cleanupError) {
        logger.warn('Failed to cleanup compressed video after error:', cleanupError);
      }
    }

    throw error;
  }
}

/**
 * Upload a profile image to Supabase Storage with retry logic
 * @param imageUri - Local URI of the image file
 * @param userId - User ID for organizing files
 * @returns Public URL of the uploaded image
 */
export async function uploadProfileImage(
  imageUri: string,
  userId: string
): Promise<string> {
  try {
    logger.log('Starting profile image upload:', imageUri);

    // Generate filename (always overwrite user's avatar)
    const fileName = `${userId}/avatar.jpg`;
    const timestamp = Date.now();

    // Read the file as base64
    const base64 = await FileSystem.readAsStringAsync(imageUri, {
      encoding: 'base64',
    });

    logger.log('Image read as base64, length:', base64.length);

    // Decode base64 to arraybuffer
    const arrayBuffer = decode(base64);

    // Upload with retries
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
      try {
        logger.log(`Upload attempt ${attempt}/${MAX_RETRIES} for profile image`);

        // Upload to Supabase Storage
        const { data, error } = await supabase.storage
          .from('blip-videos')
          .upload(fileName, arrayBuffer, {
            contentType: 'image/jpeg',
            upsert: true, // Overwrite existing avatar
          });

        if (error) {
          throw new Error(`Failed to upload profile image: ${error.message}`);
        }

        logger.log('Profile image uploaded successfully:', data);

        // Get public URL with cache busting
        const { data: urlData } = supabase.storage
          .from('blip-videos')
          .getPublicUrl(fileName);

        // Add timestamp to bust cache
        const publicUrl = `${urlData.publicUrl}?t=${timestamp}`;

        logger.log('Profile image public URL:', publicUrl);

        return publicUrl;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error('Unknown upload error');
        logger.error(`Profile image upload attempt ${attempt} failed:`, lastError.message);

        if (attempt < MAX_RETRIES) {
          const delay = RETRY_DELAY_MS * attempt;
          logger.log(`Retrying in ${delay}ms...`);
          await sleep(delay);
        }
      }
    }

    throw lastError || new Error('Profile image upload failed after all retries');
  } catch (error) {
    logger.error('Error in uploadProfileImage:', error);
    throw error;
  }
}

/**
 * Generate a signed URL for a video file
 * @param filePath - Storage path of the video (e.g., "userId/timestamp.mp4")
 * @param expiresIn - URL expiry time in seconds (default: 1 hour)
 * @returns Signed URL that expires after the specified time
 */
export async function generateSignedUrl(
  filePath: string,
  expiresIn: number = 3600 // 1 hour default
): Promise<string> {
  try {
    logger.log(`Generating signed URL for: ${filePath}, expires in ${expiresIn}s`);

    const { data, error } = await supabase.storage
      .from('blip-videos')
      .createSignedUrl(filePath, expiresIn);

    if (error) {
      logger.error('Error generating signed URL:', error);
      throw new Error(`Failed to generate signed URL: ${error.message}`);
    }

    if (!data?.signedUrl) {
      throw new Error('No signed URL returned from Supabase');
    }

    logger.log('Signed URL generated successfully');
    return data.signedUrl;
  } catch (error) {
    logger.error('Error in generateSignedUrl:', error);
    throw error;
  }
}

/**
 * Extract file path from a URL (for backward compatibility with existing URLs)
 * @param url - Full URL or file path
 * @returns Storage file path
 */
export function extractFilePath(url: string): string {
  try {
    // If it's already a path (no protocol), return as-is
    if (!url.includes('://')) {
      return url;
    }

    // Extract path from full URL
    const urlObj = new URL(url);
    const pathParts = urlObj.pathname.split('/');

    // Find where the file path starts (after bucket name)
    const bucketIndex = pathParts.indexOf('blip-videos');
    if (bucketIndex !== -1 && bucketIndex < pathParts.length - 1) {
      return pathParts.slice(bucketIndex + 1).join('/');
    }

    // Fallback: assume last 2 parts are userId/filename
    return pathParts.slice(-2).join('/');
  } catch (error) {
    logger.error('Error extracting file path:', error);
    return url; // Return original if parsing fails
  }
}

/**
 * Delete a video from Supabase Storage
 * @param videoUrl - Public URL or file path of the video to delete
 * @returns Success boolean
 */
export async function deleteVideo(videoUrl: string): Promise<boolean> {
  try {
    const filePath = extractFilePath(videoUrl);
    logger.log(`Deleting video: ${filePath}`);

    const { error } = await supabase.storage
      .from('blip-videos')
      .remove([filePath]);

    if (error) {
      logger.error('Error deleting video:', error);
      return false;
    }

    logger.log('Video deleted successfully');
    return true;
  } catch (error) {
    logger.error('Error in deleteVideo:', error);
    return false;
  }
}
