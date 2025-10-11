import { Video } from 'react-native-compressor';
import * as VideoThumbnails from 'expo-video-thumbnails';
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from '../../supabase';
import {
  compressVideo,
  generateThumbnail,
  uploadThumbnail,
  processVideoThumbnail,
  validateVideoSize,
} from '../video';

// Mock modules
jest.mock('react-native-compressor');
jest.mock('expo-video-thumbnails');
jest.mock('expo-file-system/legacy');
jest.mock('base64-arraybuffer');
jest.mock('../../supabase');

describe('Video Utility', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('compressVideo', () => {
    const mockVideoUri = 'file:///mock/video.mp4';
    const mockCompressedUri = 'file:///mock/compressed/video.mp4';

    it('should compress video successfully with default bitrate', async () => {
      // Mock file info before compression (10 MB file)
      (FileSystem.getInfoAsync as jest.Mock)
        .mockResolvedValueOnce({
          exists: true,
          size: 10 * 1024 * 1024, // 10 MB
        })
        // Mock file info after compression (5 MB file)
        .mockResolvedValueOnce({
          exists: true,
          size: 5 * 1024 * 1024, // 5 MB
        });

      (Video.compress as jest.Mock).mockResolvedValue(mockCompressedUri);

      const result = await compressVideo(mockVideoUri);

      expect(FileSystem.getInfoAsync).toHaveBeenCalledWith(mockVideoUri);
      expect(Video.compress).toHaveBeenCalledWith(
        mockVideoUri,
        {
          compressionMethod: 'auto',
          bitrate: 2.5 * 1000000, // Default 2.5 Mbps converted to bps
          maxSize: 1920,
          minimumFileSizeForCompress: 0,
        },
        expect.any(Function)
      );
      expect(result).toBe(mockCompressedUri);
    });

    it('should compress video with custom bitrate', async () => {
      const customBitrate = 5;

      (FileSystem.getInfoAsync as jest.Mock)
        .mockResolvedValueOnce({
          exists: true,
          size: 10 * 1024 * 1024,
        })
        .mockResolvedValueOnce({
          exists: true,
          size: 6 * 1024 * 1024,
        });

      (Video.compress as jest.Mock).mockResolvedValue(mockCompressedUri);

      await compressVideo(mockVideoUri, customBitrate);

      expect(Video.compress).toHaveBeenCalledWith(
        mockVideoUri,
        expect.objectContaining({
          bitrate: customBitrate * 1000000,
        }),
        expect.any(Function)
      );
    });

    it('should throw error when video file does not exist', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: false,
      });

      await expect(compressVideo(mockVideoUri)).rejects.toThrow(
        'Video compression failed: Video file does not exist'
      );
    });

    it('should setup timeout mechanism for compression', async () => {
      (FileSystem.getInfoAsync as jest.Mock)
        .mockResolvedValueOnce({
          exists: true,
          size: 10 * 1024 * 1024,
        })
        .mockResolvedValueOnce({
          exists: true,
          size: 5 * 1024 * 1024,
        });

      (Video.compress as jest.Mock).mockResolvedValue(mockCompressedUri);

      const result = await compressVideo(mockVideoUri);

      // Verify compression works and timeout was calculated
      expect(result).toBe(mockCompressedUri);
      expect(console.log).toHaveBeenCalledWith(
        expect.stringContaining('Compression timeout set to:')
      );
    });

    it('should log timeout calculation for different file sizes', async () => {
      const testCases = [
        { size: 5 * 1024 * 1024, expectedTimeout: 60 }, // 5MB -> 60s minimum
        { size: 20 * 1024 * 1024, expectedTimeout: 100 }, // 20MB -> 100s
        { size: 50 * 1024 * 1024, expectedTimeout: 180 }, // 50MB -> 180s max
      ];

      for (const testCase of testCases) {
        jest.clearAllMocks();

        (FileSystem.getInfoAsync as jest.Mock)
          .mockResolvedValueOnce({
            exists: true,
            size: testCase.size,
          })
          .mockResolvedValueOnce({
            exists: true,
            size: testCase.size / 2,
          });

        (Video.compress as jest.Mock).mockResolvedValue(mockCompressedUri);

        await compressVideo(mockVideoUri);

        // Verify that timeout logging occurred with correct timeout value
        // The logger logs a single template string with the timeout value
        expect(console.log).toHaveBeenCalledWith(
          `Compression timeout set to: ${testCase.expectedTimeout}s`
        );
      }
    });

    it('should handle compression error', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        size: 10 * 1024 * 1024,
      });

      (Video.compress as jest.Mock).mockRejectedValue(
        new Error('Compression failed')
      );

      await expect(compressVideo(mockVideoUri)).rejects.toThrow(
        'Video compression failed: Compression failed'
      );
    });

    it('should log compression progress', async () => {
      (FileSystem.getInfoAsync as jest.Mock)
        .mockResolvedValueOnce({
          exists: true,
          size: 10 * 1024 * 1024,
        })
        .mockResolvedValueOnce({
          exists: true,
          size: 5 * 1024 * 1024,
        });

      let progressCallback: ((progress: number) => void) | undefined;
      (Video.compress as jest.Mock).mockImplementation(
        (uri, options, callback) => {
          progressCallback = callback;
          return Promise.resolve(mockCompressedUri);
        }
      );

      await compressVideo(mockVideoUri);

      // Verify progress callback is passed
      expect(Video.compress).toHaveBeenCalledWith(
        expect.any(String),
        expect.any(Object),
        expect.any(Function)
      );

      // Simulate progress updates
      if (progressCallback) {
        progressCallback(0.5);
        expect(console.log).toHaveBeenCalledWith(
          'Compression progress:',
          '50.0%'
        );
      }
    });

    it('should handle file info error gracefully', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockRejectedValue(
        new Error('File system error')
      );

      await expect(compressVideo(mockVideoUri)).rejects.toThrow(
        'Video compression failed: File system error'
      );
    });
  });

  describe('generateThumbnail', () => {
    const mockVideoUri = 'file:///mock/video.mp4';
    const mockThumbnailUri = 'file:///mock/thumbnail.jpg';

    it('should generate thumbnail with default time', async () => {
      (VideoThumbnails.getThumbnailAsync as jest.Mock).mockResolvedValue({
        uri: mockThumbnailUri,
      });

      const result = await generateThumbnail(mockVideoUri);

      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledWith(
        mockVideoUri,
        {
          time: 0,
          quality: 0.8,
        }
      );
      expect(result).toBe(mockThumbnailUri);
    });

    it('should generate thumbnail at specific time', async () => {
      const timeMs = 5000;

      (VideoThumbnails.getThumbnailAsync as jest.Mock).mockResolvedValue({
        uri: mockThumbnailUri,
      });

      const result = await generateThumbnail(mockVideoUri, timeMs);

      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledWith(
        mockVideoUri,
        {
          time: timeMs,
          quality: 0.8,
        }
      );
      expect(result).toBe(mockThumbnailUri);
    });

    it('should handle thumbnail generation error', async () => {
      (VideoThumbnails.getThumbnailAsync as jest.Mock).mockRejectedValue(
        new Error('Thumbnail generation failed')
      );

      await expect(generateThumbnail(mockVideoUri)).rejects.toThrow(
        'Thumbnail generation failed: Thumbnail generation failed'
      );
    });

    it('should handle unknown errors', async () => {
      (VideoThumbnails.getThumbnailAsync as jest.Mock).mockRejectedValue(
        'Unknown error string'
      );

      await expect(generateThumbnail(mockVideoUri)).rejects.toThrow(
        'Thumbnail generation failed: Unknown error'
      );
    });
  });

  describe('uploadThumbnail', () => {
    const mockThumbnailUri = 'file:///mock/thumbnail.jpg';
    const mockUserId = 'user-123';
    const mockVideoFileName = 'video-456';
    const mockBase64 = 'mock-base64-data';
    const mockArrayBuffer = new ArrayBuffer(100);
    const mockPublicUrl = 'https://example.com/storage/thumbnail.jpg';

    beforeEach(() => {
      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(
        mockBase64
      );
      (decode as jest.Mock).mockReturnValue(mockArrayBuffer);
    });

    it('should upload thumbnail successfully', async () => {
      const mockUpload = jest.fn().mockResolvedValue({
        data: { path: 'user-123/video-456_thumb.jpg' },
        error: null,
      });

      const mockGetPublicUrl = jest.fn().mockReturnValue({
        data: { publicUrl: mockPublicUrl },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });

      const result = await uploadThumbnail(
        mockThumbnailUri,
        mockUserId,
        mockVideoFileName
      );

      expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith(
        mockThumbnailUri,
        { encoding: 'base64' }
      );
      expect(decode).toHaveBeenCalledWith(mockBase64);
      expect(supabase.storage.from).toHaveBeenCalledWith('blip-videos');
      expect(mockUpload).toHaveBeenCalledWith(
        'user-123/video-456_thumb.jpg',
        mockArrayBuffer,
        {
          contentType: 'image/jpeg',
          upsert: false,
        }
      );
      expect(mockGetPublicUrl).toHaveBeenCalledWith(
        'user-123/video-456_thumb.jpg'
      );
      expect(result).toBe(mockPublicUrl);
    });

    it('should handle upload error', async () => {
      const mockError = new Error('Upload failed');
      const mockUpload = jest.fn().mockResolvedValue({
        data: null,
        error: mockError,
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
      });

      await expect(
        uploadThumbnail(mockThumbnailUri, mockUserId, mockVideoFileName)
      ).rejects.toThrow('Failed to upload thumbnail: Upload failed');
    });

    it('should handle file read error', async () => {
      (FileSystem.readAsStringAsync as jest.Mock).mockRejectedValue(
        new Error('File read failed')
      );

      await expect(
        uploadThumbnail(mockThumbnailUri, mockUserId, mockVideoFileName)
      ).rejects.toThrow('File read failed');
    });

    it('should handle base64 decode error', async () => {
      (decode as jest.Mock).mockImplementation(() => {
        throw new Error('Decode failed');
      });

      await expect(
        uploadThumbnail(mockThumbnailUri, mockUserId, mockVideoFileName)
      ).rejects.toThrow('Decode failed');
    });
  });

  describe('processVideoThumbnail', () => {
    const mockVideoUri = 'file:///mock/video.mp4';
    const mockThumbnailUri = 'file:///mock/thumbnail.jpg';
    const mockUserId = 'user-123';
    const mockVideoFileName = 'video-456';
    const mockPublicUrl = 'https://example.com/storage/thumbnail.jpg';

    beforeEach(() => {
      (VideoThumbnails.getThumbnailAsync as jest.Mock).mockResolvedValue({
        uri: mockThumbnailUri,
      });

      (FileSystem.readAsStringAsync as jest.Mock).mockResolvedValue(
        'mock-base64'
      );
      (decode as jest.Mock).mockReturnValue(new ArrayBuffer(100));

      const mockUpload = jest.fn().mockResolvedValue({
        data: { path: 'user-123/video-456_thumb.jpg' },
        error: null,
      });

      const mockGetPublicUrl = jest.fn().mockReturnValue({
        data: { publicUrl: mockPublicUrl },
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
        getPublicUrl: mockGetPublicUrl,
      });

      (FileSystem.deleteAsync as jest.Mock).mockResolvedValue(undefined);
    });

    it('should process thumbnail successfully with default time', async () => {
      const result = await processVideoThumbnail(
        mockVideoUri,
        mockUserId,
        mockVideoFileName
      );

      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledWith(
        mockVideoUri,
        {
          time: 2000, // Default time
          quality: 0.8,
        }
      );
      expect(result).toBe(mockPublicUrl);
      expect(FileSystem.deleteAsync).toHaveBeenCalledWith(mockThumbnailUri, {
        idempotent: true,
      });
    });

    it('should process thumbnail with custom time', async () => {
      const customTime = 5000;

      const result = await processVideoThumbnail(
        mockVideoUri,
        mockUserId,
        mockVideoFileName,
        customTime
      );

      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledWith(
        mockVideoUri,
        {
          time: customTime,
          quality: 0.8,
        }
      );
      expect(result).toBe(mockPublicUrl);
    });

    it('should fallback to 1000ms if thumbnail generation fails at specified time', async () => {
      (VideoThumbnails.getThumbnailAsync as jest.Mock)
        .mockRejectedValueOnce(new Error('Generation failed at 2000ms'))
        .mockResolvedValueOnce({ uri: mockThumbnailUri });

      const result = await processVideoThumbnail(
        mockVideoUri,
        mockUserId,
        mockVideoFileName
      );

      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenCalledTimes(2);
      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenNthCalledWith(
        1,
        mockVideoUri,
        {
          time: 2000,
          quality: 0.8,
        }
      );
      expect(VideoThumbnails.getThumbnailAsync).toHaveBeenNthCalledWith(
        2,
        mockVideoUri,
        {
          time: 1000,
          quality: 0.8,
        }
      );
      expect(result).toBe(mockPublicUrl);
    });

    it('should throw error if both thumbnail attempts fail', async () => {
      (VideoThumbnails.getThumbnailAsync as jest.Mock)
        .mockRejectedValueOnce(new Error('Failed at 2000ms'))
        .mockRejectedValueOnce(new Error('Failed at 1000ms'));

      await expect(
        processVideoThumbnail(mockVideoUri, mockUserId, mockVideoFileName)
      ).rejects.toThrow('Failed to generate thumbnail at any timestamp');
    });

    it('should cleanup temporary thumbnail file', async () => {
      await processVideoThumbnail(
        mockVideoUri,
        mockUserId,
        mockVideoFileName
      );

      expect(FileSystem.deleteAsync).toHaveBeenCalledWith(mockThumbnailUri, {
        idempotent: true,
      });
    });

    it('should continue if cleanup fails', async () => {
      (FileSystem.deleteAsync as jest.Mock).mockRejectedValue(
        new Error('Cleanup failed')
      );

      const result = await processVideoThumbnail(
        mockVideoUri,
        mockUserId,
        mockVideoFileName
      );

      expect(result).toBe(mockPublicUrl);
      expect(console.warn).toHaveBeenCalledWith(
        'Failed to delete temporary thumbnail:',
        expect.any(Error)
      );
    });

    it('should propagate upload errors', async () => {
      const mockUpload = jest.fn().mockResolvedValue({
        data: null,
        error: new Error('Upload failed'),
      });

      (supabase.storage.from as jest.Mock).mockReturnValue({
        upload: mockUpload,
      });

      await expect(
        processVideoThumbnail(mockVideoUri, mockUserId, mockVideoFileName)
      ).rejects.toThrow('Failed to upload thumbnail: Upload failed');
    });
  });

  describe('validateVideoSize', () => {
    const mockVideoUri = 'file:///mock/video.mp4';

    it('should validate video size within limit', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        size: 50 * 1024 * 1024, // 50 MB
      });

      const result = await validateVideoSize(mockVideoUri, 100);

      expect(result).toEqual({
        isValid: true,
        sizeMB: 50,
      });
    });

    it('should use default max size of 100 MB', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        size: 80 * 1024 * 1024, // 80 MB
      });

      const result = await validateVideoSize(mockVideoUri);

      expect(result).toEqual({
        isValid: true,
        sizeMB: 80,
      });
    });

    it('should reject video exceeding size limit', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        size: 150 * 1024 * 1024, // 150 MB
      });

      const result = await validateVideoSize(mockVideoUri, 100);

      expect(result).toEqual({
        isValid: false,
        sizeMB: 150,
        error: 'Video size (150.00 MB) exceeds maximum allowed size (100 MB)',
      });
    });

    it('should handle non-existent video file', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: false,
      });

      const result = await validateVideoSize(mockVideoUri);

      expect(result).toEqual({
        isValid: false,
        sizeMB: 0,
        error: 'Video file does not exist',
      });
    });

    it('should handle file info error', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockRejectedValue(
        new Error('File system error')
      );

      const result = await validateVideoSize(mockVideoUri);

      expect(result).toEqual({
        isValid: false,
        sizeMB: 0,
        error: 'File system error',
      });
    });

    it('should handle unknown errors', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockRejectedValue(
        'Unknown error string'
      );

      const result = await validateVideoSize(mockVideoUri);

      expect(result).toEqual({
        isValid: false,
        sizeMB: 0,
        error: 'Unknown error',
      });
    });

    it('should handle missing size property', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        // No size property
      });

      const result = await validateVideoSize(mockVideoUri);

      expect(result).toEqual({
        isValid: true,
        sizeMB: 0,
      });
    });

    it('should validate exactly at the limit', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        size: 100 * 1024 * 1024, // Exactly 100 MB
      });

      const result = await validateVideoSize(mockVideoUri, 100);

      expect(result).toEqual({
        isValid: true,
        sizeMB: 100,
      });
    });

    it('should validate just over the limit', async () => {
      (FileSystem.getInfoAsync as jest.Mock).mockResolvedValue({
        exists: true,
        size: 100 * 1024 * 1024 + 1, // 100 MB + 1 byte
      });

      const result = await validateVideoSize(mockVideoUri, 100);

      expect(result.isValid).toBe(false);
      expect(result.sizeMB).toBeGreaterThan(100);
      expect(result.error).toContain('exceeds maximum allowed size');
    });
  });
});
