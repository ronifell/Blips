import { Video } from 'react-native-compressor';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as FileSystem from 'expo-file-system/legacy';
import { supabase } from '../supabase';
import { decode } from 'base64-arraybuffer';
import { logger } from './logger';

/**
 * Compress a video file using react-native-compressor
 * @param videoUri - Local URI of the video file to compress
 * @param bitrate - Target bitrate in Mbps (default: 2.5)
 * @returns URI of the compressed video file
 */
export async function compressVideo(
  videoUri: string,
  bitrate: number = 2.5
): Promise<string> {
  try {
    logger.log('Starting video compression:', videoUri);

    // Get file info before compression
    const fileInfo = await FileSystem.getInfoAsync(videoUri);
    if (!fileInfo.exists) {
      throw new Error('Video file does not exist');
    }

    const originalSize = ('size' in fileInfo ? fileInfo.size : 0) / (1024 * 1024); // Size in MB
    logger.log(`Original video size: ${originalSize.toFixed(2)} MB`);

    // Calculate dynamic timeout: 5 seconds per MB, minimum 60s, maximum 180s
    const COMPRESSION_TIMEOUT = Math.max(60000, Math.min(180000, originalSize * 5000));
    logger.log(`Compression timeout set to: ${COMPRESSION_TIMEOUT / 1000}s`);

    // Convert bitrate from Mbps to bps (bits per second)
    const bitrateInBps = bitrate * 1000000;

    // Compress the video with timeout
    const compressionPromise = Video.compress(
      videoUri,
      {
        compressionMethod: 'auto',
        bitrate: bitrateInBps,
        maxSize: 1920, // Max width or height in pixels
        minimumFileSizeForCompress: 0, // Always compress
      },
      (progress) => {
        logger.log('Compression progress:', `${(progress * 100).toFixed(1)}%`);
      }
    );

    const timeoutPromise = new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error('Video compression timed out')), COMPRESSION_TIMEOUT);
    });

    const compressedUri = await Promise.race([compressionPromise, timeoutPromise]);

    // Get compressed file size
    const compressedInfo = await FileSystem.getInfoAsync(compressedUri);
    const compressedSize = ('size' in compressedInfo ? compressedInfo.size : 0) / (1024 * 1024);
    const compressionRatio = ((1 - compressedSize / originalSize) * 100).toFixed(1);

    logger.log(`Compressed video size: ${compressedSize.toFixed(2)} MB`);
    logger.log(`Compression ratio: ${compressionRatio}%`);

    return compressedUri;
  } catch (error) {
    logger.error('Error compressing video:', error);
    throw new Error(`Video compression failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Generate a thumbnail from a video file
 * @param videoUri - Local URI of the video file
 * @param timeMs - Time in milliseconds to extract the frame (default: 0 for first frame)
 * @returns URI of the generated thumbnail
 */
export async function generateThumbnail(
  videoUri: string,
  timeMs: number = 0
): Promise<string> {
  try {
    logger.log('Generating thumbnail for:', videoUri);

    const { uri } = await VideoThumbnails.getThumbnailAsync(
      videoUri,
      {
        time: timeMs,
        quality: 0.8, // 0-1, with 1 being highest quality
      }
    );

    logger.log('Thumbnail generated:', uri);
    return uri;
  } catch (error) {
    logger.error('Error generating thumbnail:', error);
    throw new Error(`Thumbnail generation failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}

/**
 * Upload a thumbnail to Supabase Storage
 * @param thumbnailUri - Local URI of the thumbnail file
 * @param userId - User ID for organizing files
 * @param videoFileName - Name of the associated video file (without extension)
 * @returns Public URL of the uploaded thumbnail
 */
export async function uploadThumbnail(
  thumbnailUri: string,
  userId: string,
  videoFileName: string
): Promise<string> {
  try {
    logger.log('Starting thumbnail upload:', thumbnailUri);

    // Read the thumbnail as base64
    const base64 = await FileSystem.readAsStringAsync(thumbnailUri, {
      encoding: 'base64',
    });

    logger.log('Thumbnail read as base64, length:', base64.length);

    // Generate filename to match video
    const fileName = `${userId}/${videoFileName}_thumb.jpg`;

    logger.log('Uploading thumbnail to:', fileName);

    // Decode base64 to arraybuffer
    const arrayBuffer = decode(base64);

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('blip-videos')
      .upload(fileName, arrayBuffer, {
        contentType: 'image/jpeg',
        upsert: false,
      });

    if (error) {
      logger.error('Error uploading thumbnail:', error);
      throw new Error(`Failed to upload thumbnail: ${error.message}`);
    }

    logger.log('Thumbnail uploaded successfully:', data);

    // Get public URL
    const { data: urlData } = supabase.storage
      .from('blip-videos')
      .getPublicUrl(fileName);

    logger.log('Thumbnail public URL:', urlData.publicUrl);

    return urlData.publicUrl;
  } catch (error) {
    logger.error('Error in uploadThumbnail:', error);
    throw error;
  }
}

/**
 * Process video thumbnail: generate and upload
 * @param videoUri - Local URI of the video file
 * @param userId - User ID for organizing files
 * @param videoFileName - Name of the associated video file (without extension)
 * @param timeMs - Time in milliseconds to extract the frame (default: 2000ms for better preview)
 * @returns Public URL of the uploaded thumbnail
 */
export async function processVideoThumbnail(
  videoUri: string,
  userId: string,
  videoFileName: string,
  timeMs: number = 2000
): Promise<string> {
  try {
    // Try generating thumbnail at specified time first
    let thumbnailUri: string;
    try {
      thumbnailUri = await generateThumbnail(videoUri, timeMs);
    } catch (error) {
      logger.warn(`Thumbnail generation at ${timeMs}ms failed, trying 1000ms:`, error);
      // Fallback to 1 second if specified time fails
      try {
        thumbnailUri = await generateThumbnail(videoUri, 1000);
      } catch (fallbackError) {
        logger.error('Thumbnail generation completely failed:', fallbackError);
        throw new Error('Failed to generate thumbnail at any timestamp');
      }
    }

    // Upload thumbnail
    const thumbnailUrl = await uploadThumbnail(thumbnailUri, userId, videoFileName);

    // Clean up temporary thumbnail file
    try {
      await FileSystem.deleteAsync(thumbnailUri, { idempotent: true });
      logger.log('Temporary thumbnail deleted');
    } catch (cleanupError) {
      logger.warn('Failed to delete temporary thumbnail:', cleanupError);
      // Non-critical error, don't throw
    }

    return thumbnailUrl;
  } catch (error) {
    logger.error('Error in processVideoThumbnail:', error);
    throw error;
  }
}

/**
 * Validate video file size
 * @param videoUri - Local URI of the video file
 * @param maxSizeMB - Maximum allowed size in MB (default: 100)
 * @returns Object with validation result and file size
 */
export async function validateVideoSize(
  videoUri: string,
  maxSizeMB: number = 100
): Promise<{ isValid: boolean; sizeMB: number; error?: string }> {
  try {
    const fileInfo = await FileSystem.getInfoAsync(videoUri);

    if (!fileInfo.exists) {
      return {
        isValid: false,
        sizeMB: 0,
        error: 'Video file does not exist',
      };
    }

    const sizeMB = ('size' in fileInfo ? fileInfo.size : 0) / (1024 * 1024);

    if (sizeMB > maxSizeMB) {
      return {
        isValid: false,
        sizeMB,
        error: `Video size (${sizeMB.toFixed(2)} MB) exceeds maximum allowed size (${maxSizeMB} MB)`,
      };
    }

    return {
      isValid: true,
      sizeMB,
    };
  } catch (error) {
    logger.error('Error validating video size:', error);
    return {
      isValid: false,
      sizeMB: 0,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
