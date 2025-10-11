import {
  uploadVideo,
  uploadProfileImage,
  deleteVideo,
} from '../storage';
import { supabase } from '../../supabase';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import {
  compressVideo,
  processVideoThumbnail,
  validateVideoSize,
} from '../../utils/video';
import { logger } from '../../utils/logger';

// Mock dependencies
jest.mock('../../supabase');
jest.mock('expo-file-system/legacy');
jest.mock('base64-arraybuffer');
jest.mock('../../utils/video');
jest.mock('../../utils/logger');

describe('Storage Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('uploadVideo', () => {
    const mockVideoUri = 'file:///path/to/video.mp4';
    const mockUserId = 'test-user-123';
    const mockCompressedUri = 'file:///path/to/compressed.mp4';
    const mockBase64 = 'base64encodedvideo';
    const mockArrayBuffer = new ArrayBuffer(8);
    const mockVideoUrl = 'https://storage.example.com/video.mp4';
    const mockThumbnailUrl = 'https://storage.example.com/thumb.jpg';

    beforeEach(() => {
      // Mock video validation - valid by default
      (validateVideoSize as jest.Mock).mockResolvedValue({
        isValid: true,
        sizeMB: 50,
      });

      // Mock video compression
      (compressVideo as jest.Mock).mockResolvedValue(mockCompressedUri);

      // Mock FileSystem operations
      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(mockBase64);
      (FileSystem.deleteAsync as jest.Mock).mockResolvedValue(undefined);

      // Mock base64 decoding
      (decode as jest.Mock).mockReturnValue(mockArrayBuffer);

      // Mock thumbnail processing
      (processVideoThumbnail as jest.Mock).mockResolvedValue(mockThumbnailUrl);

      // Mock Supabase storage upload
      const mockUpload = jest.fn().mockResolvedValue({
        data: { path: 'test-user-123/123456789.mp4' },
        error: null,
      });

      const mockGetPublicUrl = jest.fn().mockReturnValue({
        data: { publicUrl: mockVideoUrl },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });
    });

    it('should successfully upload video with compression and thumbnail', async () => {
      const result = await uploadVideo(mockVideoUri, mockUserId);

      // Verify validation was called
      expect(validateVideoSize).toHaveBeenCalledWith(mockVideoUri, 100);

      // Verify compression was attempted
      expect(compressVideo).toHaveBeenCalledWith(mockVideoUri, 2.5);

      // Verify file was read as base64
      expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith(mockCompressedUri, {
        encoding: 'base64',
      });

      // Verify base64 was decoded
      expect(decode).toHaveBeenCalledWith(mockBase64);

      // Verify Supabase upload was called
      expect(supabase.storage.from).toHaveBeenCalledWith('blip-videos');

      // Verify thumbnail was processed
      expect(processVideoThumbnail).toHaveBeenCalled();

      // Verify compressed file was cleaned up
      expect(FileSystem.deleteAsync).toHaveBeenCalledWith(mockCompressedUri, {
        idempotent: true,
      });

      // Verify result contains URLs
      expect(result).toEqual({
        videoUrl: mockVideoUrl,
        thumbnailUrl: mockThumbnailUrl,
      });
    });

    it('should use original video if compression fails', async () => {
      // Mock compression failure
      (compressVideo as jest.Mock).mockRejectedValue(new Error('Compression failed'));

      const result = await uploadVideo(mockVideoUri, mockUserId);

      // Should use original video URI for reading
      expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith(mockVideoUri, {
        encoding: 'base64',
      });

      // Should not attempt to delete original video
      expect(FileSystem.deleteAsync).not.toHaveBeenCalledWith(mockVideoUri, expect.any(Object));

      expect(result).toEqual({
        videoUrl: mockVideoUrl,
        thumbnailUrl: mockThumbnailUrl,
      });
    });

    it('should throw error when video validation fails', async () => {
      // Mock validation failure
      (validateVideoSize as jest.Mock).mockResolvedValue({
        isValid: false,
        sizeMB: 150,
        error: 'Video size exceeds maximum',
      });

      await expect(uploadVideo(mockVideoUri, mockUserId)).rejects.toThrow(
        'Video size exceeds maximum'
      );

      // Should not proceed with compression or upload
      expect(compressVideo).not.toHaveBeenCalled();
      expect(supabase.storage.from).not.toHaveBeenCalled();
    });

    it('should retry upload on failure and succeed', async () => {
      // Mock first attempt failure, second attempt success
      const mockUpload = jest
        .fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          data: { path: 'test-user-123/123456789.mp4' },
          error: null,
        });

      const mockGetPublicUrl = jest.fn().mockReturnValue({
        data: { publicUrl: mockVideoUrl },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });

      const result = await uploadVideo(mockVideoUri, mockUserId);

      // Should have attempted upload twice
      expect(mockUpload).toHaveBeenCalledTimes(2);
      expect(result.videoUrl).toBe(mockVideoUrl);
    });

    it('should fail after max retries', async () => {
      // Mock all attempts failing
      const mockUpload = jest.fn().mockRejectedValue(new Error('Network error'));

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: jest.fn(),
      });

      await expect(uploadVideo(mockVideoUri, mockUserId)).rejects.toThrow('Network error');

      // Should have attempted 3 times
      expect(mockUpload).toHaveBeenCalledTimes(3);

      // Should clean up compressed file even on failure
      expect(FileSystem.deleteAsync).toHaveBeenCalledWith(mockCompressedUri, {
        idempotent: true,
      });
    });

    it('should handle Supabase upload error response', async () => {
      // Mock Supabase error in response
      const mockUpload = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Storage quota exceeded' },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: jest.fn(),
      });

      await expect(uploadVideo(mockVideoUri, mockUserId)).rejects.toThrow(
        'Failed to upload video: Storage quota exceeded'
      );
    });

    it('should return empty thumbnail URL if thumbnail generation fails', async () => {
      // Mock thumbnail failure
      (processVideoThumbnail as jest.Mock).mockRejectedValue(
        new Error('Thumbnail generation failed')
      );

      const result = await uploadVideo(mockVideoUri, mockUserId);

      // Upload should still succeed
      expect(result.videoUrl).toBe(mockVideoUrl);
      // Thumbnail should be empty
      expect(result.thumbnailUrl).toBe('');
    });

    it('should handle cleanup failure gracefully', async () => {
      // Mock cleanup failure
      (FileSystem.deleteAsync as jest.Mock).mockRejectedValue(
        new Error('Delete failed')
      );

      const result = await uploadVideo(mockVideoUri, mockUserId);

      // Upload should still succeed despite cleanup failure
      expect(result.videoUrl).toBe(mockVideoUrl);
      expect(result.thumbnailUrl).toBe(mockThumbnailUrl);
    });
  });

  describe('uploadProfileImage', () => {
    const mockImageUri = 'file:///path/to/image.jpg';
    const mockUserId = 'test-user-123';
    const mockBase64 = 'base64encodedimage';
    const mockArrayBuffer = new ArrayBuffer(8);
    const mockImageUrl = 'https://storage.example.com/avatar.jpg';

    beforeEach(() => {
      // Mock FileSystem operations
      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(mockBase64);

      // Mock base64 decoding
      (decode as jest.Mock).mockReturnValue(mockArrayBuffer);

      // Mock Date.now for timestamp
      jest.spyOn(Date, 'now').mockReturnValue(1234567890);

      // Mock Supabase storage upload
      const mockUpload = jest.fn().mockResolvedValue({
        data: { path: 'test-user-123/avatar.jpg' },
        error: null,
      });

      const mockGetPublicUrl = jest.fn().mockReturnValue({
        data: { publicUrl: mockImageUrl },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });
    });

    it('should successfully upload profile image', async () => {
      const result = await uploadProfileImage(mockImageUri, mockUserId);

      // Verify file was read as base64
      expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith(mockImageUri, {
        encoding: 'base64',
      });

      // Verify base64 was decoded
      expect(decode).toHaveBeenCalledWith(mockBase64);

      // Verify Supabase upload was called with correct parameters
      expect(supabase.storage.from).toHaveBeenCalledWith('blip-videos');

      // Verify result contains URL with cache busting timestamp
      expect(result).toBe(`${mockImageUrl}?t=1234567890`);
    });

    it('should upload with upsert enabled to overwrite existing avatar', async () => {
      const mockUpload = jest.fn().mockResolvedValue({
        data: { path: 'test-user-123/avatar.jpg' },
        error: null,
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: jest.fn().mockReturnValue({
          data: { publicUrl: mockImageUrl },
        }),
      });

      await uploadProfileImage(mockImageUri, mockUserId);

      // Verify upload was called with upsert: true
      expect(mockUpload).toHaveBeenCalledWith(
        `${mockUserId}/avatar.jpg`,
        mockArrayBuffer,
        {
          contentType: 'image/jpeg',
          upsert: true,
        }
      );
    });

    it('should retry upload on failure and succeed', async () => {
      // Mock first attempt failure, second attempt success
      const mockUpload = jest
        .fn()
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          data: { path: 'test-user-123/avatar.jpg' },
          error: null,
        });

      const mockGetPublicUrl = jest.fn().mockReturnValue({
        data: { publicUrl: mockImageUrl },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });

      const result = await uploadProfileImage(mockImageUri, mockUserId);

      // Should have attempted upload twice
      expect(mockUpload).toHaveBeenCalledTimes(2);
      expect(result).toContain(mockImageUrl);
    });

    it('should fail after max retries', async () => {
      // Mock all attempts failing
      const mockUpload = jest.fn().mockRejectedValue(new Error('Network error'));

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: jest.fn(),
      });

      await expect(uploadProfileImage(mockImageUri, mockUserId)).rejects.toThrow('Network error');

      // Should have attempted 3 times
      expect(mockUpload).toHaveBeenCalledTimes(3);
    });

    it('should handle Supabase upload error response', async () => {
      // Mock Supabase error in response
      const mockUpload = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Invalid file type' },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: jest.fn(),
      });

      await expect(uploadProfileImage(mockImageUri, mockUserId)).rejects.toThrow(
        'Failed to upload profile image: Invalid file type'
      );
    });

    it('should handle file read error', async () => {
      // Mock file read failure
      (FileSystem.readAsStringAsync as jest.Mock).mockRejectedValue(
        new Error('File not found')
      );

      await expect(uploadProfileImage(mockImageUri, mockUserId)).rejects.toThrow(
        'File not found'
      );

      // Should not attempt upload
      expect(supabase.storage.from).not.toHaveBeenCalled();
    });
  });

  describe('deleteVideo', () => {
    it('should successfully delete video from storage', async () => {
      const mockVideoUrl = 'https://storage.example.com/bucket/test-user-123/1234567890.mp4';

      // Mock Supabase storage remove
      const mockRemove = jest.fn().mockResolvedValue({
        data: null,
        error: null,
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        remove: mockRemove,
      });

      const result = await deleteVideo(mockVideoUrl);

      // Verify Supabase remove was called with correct file path
      expect(supabase.storage.from).toHaveBeenCalledWith('blip-videos');
      expect(mockRemove).toHaveBeenCalledWith(['test-user-123/1234567890.mp4']);

      // Verify result is true
      expect(result).toBe(true);
    });

    it('should return false when Supabase returns an error', async () => {
      const mockVideoUrl = 'https://storage.example.com/bucket/test-user-123/1234567890.mp4';

      // Mock Supabase error
      const mockRemove = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'File not found' },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        remove: mockRemove,
      });

      const result = await deleteVideo(mockVideoUrl);

      // Verify result is false on error
      expect(result).toBe(false);
    });

    it('should handle invalid URL format gracefully', async () => {
      const invalidUrl = 'not-a-valid-url';

      const result = await deleteVideo(invalidUrl);

      // Should return false for invalid URL
      expect(result).toBe(false);

      // Should not attempt to call Supabase
      expect(supabase.storage.from).not.toHaveBeenCalled();
    });

    it('should return false when delete operation throws exception', async () => {
      const mockVideoUrl = 'https://storage.example.com/bucket/test-user-123/1234567890.mp4';

      // Mock exception during delete
      const mockRemove = jest.fn().mockRejectedValue(new Error('Network error'));

      (supabase.storage.from as jest.Mock).mockReturnValue({
        remove: mockRemove,
      });

      const result = await deleteVideo(mockVideoUrl);

      // Should return false on exception
      expect(result).toBe(false);
    });

    it('should extract correct file path from complex URLs', async () => {
      const mockVideoUrl = 'https://storage.example.com/bucket/v1/object/public/blip-videos/user-abc/9876543210.mp4?token=xyz';

      const mockRemove = jest.fn().mockResolvedValue({
        data: null,
        error: null,
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        remove: mockRemove,
      });

      await deleteVideo(mockVideoUrl);

      // Should extract the last two path segments (userId/filename)
      expect(mockRemove).toHaveBeenCalledWith(['user-abc/9876543210.mp4']);
    });
  });
});
