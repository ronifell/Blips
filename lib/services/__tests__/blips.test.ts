import {
  createBlip,
  getBlipById,
  getNearbyBlips,
  deleteBlip,
  updateBlip,
  incrementBlipViews,
  getUserBlips,
  toggleLike,
  getBlipLikes,
} from '../blips';
import { supabase } from '../../supabase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

// Mock dependencies
jest.mock('../../supabase');
jest.mock('@react-native-async-storage/async-storage');
jest.mock('expo-constants');
jest.mock('../notifications', () => ({
  sendBlipLikeNotification: jest.fn(),
}));

// Mock global fetch
global.fetch = jest.fn();

describe('Blips Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Setup default Constants mock
    (Constants as any).expoConfig = {
      extra: {
        supabaseUrl: 'https://test.supabase.co',
        supabaseAnonKey: 'test-anon-key',
      },
    };
  });

  describe('createBlip', () => {
    it('should create a blip successfully', async () => {
      const mockUser = { id: 'user-123' };
      const mockBlip = {
        id: 'blip-123',
        user_id: 'user-123',
        video_url: 'https://example.com/video.mp4',
        latitude: 37.7749,
        longitude: -122.4194,
        title: 'Test Blip',
        description: 'Test description',
        duration: 30,
        thumbnail_url: 'https://example.com/thumb.jpg',
        visibility: 'public',
        views_count: 0,
        is_public: true,
        scheduled_at: null,
        delete_at: null,
        is_scheduled: false,
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      // Mock getUser
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock insert
      const mockSingle = jest.fn().mockResolvedValue({
        data: mockBlip,
        error: null,
      });
      const mockSelect = jest.fn().mockReturnValue({ single: mockSingle });
      const mockInsert = jest.fn().mockReturnValue({ select: mockSelect });
      (supabase.from as jest.Mock).mockReturnValue({
        insert: mockInsert,
      });

      const input = {
        video_url: 'https://example.com/video.mp4',
        latitude: 37.7749,
        longitude: -122.4194,
        title: 'Test Blip',
        description: 'Test description',
        duration: 30,
        thumbnail_url: 'https://example.com/thumb.jpg',
      };

      const result = await createBlip(input);

      expect(supabase.auth.getUser).toHaveBeenCalled();
      expect(supabase.from).toHaveBeenCalledWith('blips');
      expect(mockInsert).toHaveBeenCalledWith([
        expect.objectContaining({
          user_id: 'user-123',
          video_url: input.video_url,
          latitude: input.latitude,
          longitude: input.longitude,
          title: input.title,
          description: input.description,
          duration: input.duration,
          thumbnail_url: input.thumbnail_url,
          visibility: 'public',
        }),
      ]);
      expect(result).toEqual(mockBlip);
    });

    it('should throw error when user is not authenticated', async () => {
      // Mock getUser to return null
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      const input = {
        video_url: 'https://example.com/video.mp4',
        latitude: 37.7749,
        longitude: -122.4194,
      };

      await expect(createBlip(input)).rejects.toThrow('User not authenticated');
    });

    it('should throw error when database insert fails', async () => {
      const mockUser = { id: 'user-123' };
      const mockError = { message: 'Database error', code: '500' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      const mockSingle = jest.fn().mockResolvedValue({
        data: null,
        error: mockError,
      });
      const mockSelect = jest.fn().mockReturnValue({ single: mockSingle });
      const mockInsert = jest.fn().mockReturnValue({ select: mockSelect });
      (supabase.from as jest.Mock).mockReturnValue({
        insert: mockInsert,
      });

      const input = {
        video_url: 'https://example.com/video.mp4',
        latitude: 37.7749,
        longitude: -122.4194,
      };

      await expect(createBlip(input)).rejects.toEqual(mockError);
    });
  });

  describe('getBlipById', () => {
    it('should fetch a blip by ID successfully', async () => {
      const mockBlip = {
        id: 'blip-123',
        user_id: 'user-123',
        video_url: 'https://example.com/video.mp4',
        latitude: 37.7749,
        longitude: -122.4194,
        title: 'Test Blip',
        views_count: 10,
        is_public: true,
        visibility: 'public',
        created_at: '2024-01-01T00:00:00Z',
        updated_at: '2024-01-01T00:00:00Z',
      };

      const mockSingle = jest.fn().mockResolvedValue({
        data: mockBlip,
        error: null,
      });
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
      });

      const result = await getBlipById('blip-123');

      expect(supabase.from).toHaveBeenCalledWith('blips');
      expect(mockSelect).toHaveBeenCalledWith('*');
      expect(mockEq).toHaveBeenCalledWith('id', 'blip-123');
      expect(result).toEqual(mockBlip);
    });

    it('should return null when blip is not found', async () => {
      const mockError = { message: 'Not found', code: 'PGRST116' };

      const mockSingle = jest.fn().mockResolvedValue({
        data: null,
        error: mockError,
      });
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
      });

      const result = await getBlipById('non-existent-id');

      expect(result).toBeNull();
    });

    it('should return null on error', async () => {
      const mockSingle = jest.fn().mockRejectedValue(new Error('Network error'));
      const mockEq = jest.fn().mockReturnValue({ single: mockSingle });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
      });

      const result = await getBlipById('blip-123');

      expect(result).toBeNull();
    });
  });

  describe('getNearbyBlips', () => {
    it('should fetch nearby blips successfully', async () => {
      const mockBlips = [
        {
          id: 'blip-1',
          user_id: 'user-1',
          video_url: 'https://example.com/video1.mp4',
          latitude: 37.7749, // San Francisco
          longitude: -122.4194,
          title: 'Blip 1',
          is_public: true,
          scheduled_at: null,
          views_count: 0,
          visibility: 'public',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
        },
        {
          id: 'blip-2',
          user_id: 'user-2',
          video_url: 'https://example.com/video2.mp4',
          latitude: 37.7750,
          longitude: -122.4195,
          title: 'Blip 2',
          is_public: true,
          scheduled_at: null,
          views_count: 0,
          visibility: 'public',
          created_at: '2024-01-01T00:00:00Z',
          updated_at: '2024-01-01T00:00:00Z',
        },
      ];

      // Mock AsyncStorage for access token
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify({ access_token: 'mock-token' })
      );

      // Mock fetch for blips
      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockBlips,
      } as Response);

      // Mock getUser (no user)
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      const result = await getNearbyBlips(37.7749, -122.4194, 10000);

      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining('/rest/v1/blips?select=*&is_public=eq.true'),
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            apikey: 'test-anon-key',
          }),
        })
      );
      expect(result.length).toBe(2);
      expect(result[0]).toHaveProperty('distance_meters');
      expect(result[0]).toHaveProperty('has_viewed', false);
    });

    it('should filter blips by radius', async () => {
      const mockBlips = [
        {
          id: 'blip-1',
          latitude: 37.7749,
          longitude: -122.4194,
          is_public: true,
          scheduled_at: null,
        },
        {
          id: 'blip-2',
          latitude: 40.7128, // New York (very far)
          longitude: -74.006,
          is_public: true,
          scheduled_at: null,
        },
      ];

      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify({ access_token: 'mock-token' })
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: true,
        json: async () => mockBlips,
      } as Response);

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      // Small radius (1000 meters) should only include nearby blip
      const result = await getNearbyBlips(37.7749, -122.4194, 1000);

      expect(result.length).toBe(1);
      expect(result[0].id).toBe('blip-1');
    });

    it('should add has_viewed flag for authenticated users', async () => {
      const mockUser = { id: 'user-123' };
      const mockBlips = [
        {
          id: 'blip-1',
          latitude: 37.7749,
          longitude: -122.4194,
          is_public: true,
          scheduled_at: null,
        },
      ];

      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify({ access_token: 'mock-token' })
      );

      // Mock fetch for blips
      (global.fetch as jest.Mock)
        .mockResolvedValueOnce({
          ok: true,
          json: async () => mockBlips,
        } as Response)
        // Mock fetch for viewed blips
        .mockResolvedValueOnce({
          ok: true,
          json: async () => [{ blip_id: 'blip-1' }],
        } as Response);

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      const result = await getNearbyBlips(37.7749, -122.4194, 10000);

      expect(result[0].has_viewed).toBe(true);
    });

    it('should return empty array on fetch error', async () => {
      (AsyncStorage.getItem as jest.Mock).mockResolvedValue(
        JSON.stringify({ access_token: 'mock-token' })
      );

      (global.fetch as jest.Mock).mockResolvedValueOnce({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
      } as Response);

      const result = await getNearbyBlips(37.7749, -122.4194, 10000);

      expect(result).toEqual([]);
    });
  });

  describe('updateBlip', () => {
    it('should update a blip successfully', async () => {
      const mockUpdatedBlip = {
        id: 'blip-123',
        title: 'Updated Title',
        description: 'Updated description',
        is_public: false,
        updated_at: '2024-01-02T00:00:00Z',
      };

      const mockSingle = jest.fn().mockResolvedValue({
        data: mockUpdatedBlip,
        error: null,
      });
      const mockSelect = jest.fn().mockReturnValue({ single: mockSingle });
      const mockEq = jest.fn().mockReturnValue({ select: mockSelect });
      const mockUpdate = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
      });

      const updates = {
        title: 'Updated Title',
        description: 'Updated description',
        is_public: false,
      };

      const result = await updateBlip('blip-123', updates);

      expect(supabase.from).toHaveBeenCalledWith('blips');
      expect(mockUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          ...updates,
          updated_at: expect.any(String),
        })
      );
      expect(mockEq).toHaveBeenCalledWith('id', 'blip-123');
      expect(result).toEqual(mockUpdatedBlip);
    });

    it('should throw error when update fails', async () => {
      const mockError = { message: 'Update failed', code: '500' };

      const mockSingle = jest.fn().mockResolvedValue({
        data: null,
        error: mockError,
      });
      const mockSelect = jest.fn().mockReturnValue({ single: mockSingle });
      const mockEq = jest.fn().mockReturnValue({ select: mockSelect });
      const mockUpdate = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        update: mockUpdate,
      });

      await expect(
        updateBlip('blip-123', { title: 'New Title' })
      ).rejects.toEqual(mockError);
    });
  });

  describe('deleteBlip', () => {
    it('should delete a blip successfully', async () => {
      const mockEq = jest.fn().mockResolvedValue({
        error: null,
      });
      const mockDelete = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        delete: mockDelete,
      });

      const result = await deleteBlip('blip-123');

      expect(supabase.from).toHaveBeenCalledWith('blips');
      expect(mockDelete).toHaveBeenCalled();
      expect(mockEq).toHaveBeenCalledWith('id', 'blip-123');
      expect(result).toBe(true);
    });

    it('should return false when delete fails', async () => {
      const mockError = { message: 'Delete failed', code: '500' };

      const mockEq = jest.fn().mockResolvedValue({
        error: mockError,
      });
      const mockDelete = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        delete: mockDelete,
      });

      const result = await deleteBlip('blip-123');

      expect(result).toBe(false);
    });

    it('should return false on exception', async () => {
      const mockEq = jest.fn().mockRejectedValue(new Error('Network error'));
      const mockDelete = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        delete: mockDelete,
      });

      const result = await deleteBlip('blip-123');

      expect(result).toBe(false);
    });
  });

  describe('incrementBlipViews', () => {
    it('should increment view count for new view', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock successful insert (new view)
      const mockInsert = jest.fn().mockResolvedValue({
        error: null,
      });
      const mockFromViews = {
        insert: mockInsert,
      };

      // Mock successful RPC call
      const mockRpc = jest.fn().mockResolvedValue({
        error: null,
      });

      (supabase.from as jest.Mock).mockReturnValue(mockFromViews);
      (supabase.rpc as jest.Mock) = mockRpc;

      await incrementBlipViews('blip-123');

      expect(mockInsert).toHaveBeenCalledWith([
        {
          blip_id: 'blip-123',
          viewer_id: 'user-123',
        },
      ]);
      expect(mockRpc).toHaveBeenCalledWith('increment', {
        row_id: 'blip-123',
        table_name: 'blips',
        column_name: 'views_count',
      });
    });

    it('should not increment for duplicate view', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock insert failure with unique constraint violation
      const mockInsert = jest.fn().mockResolvedValue({
        error: { code: '23505', message: 'Duplicate key' },
      });
      const mockFromViews = {
        insert: mockInsert,
      };

      const mockRpc = jest.fn();
      (supabase.from as jest.Mock).mockReturnValue(mockFromViews);
      (supabase.rpc as jest.Mock) = mockRpc;

      await incrementBlipViews('blip-123');

      expect(mockInsert).toHaveBeenCalled();
      // RPC should NOT be called for duplicate views
      expect(mockRpc).not.toHaveBeenCalled();
    });

    it('should do nothing when user is not authenticated', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      const mockInsert = jest.fn();
      const mockRpc = jest.fn();
      (supabase.from as jest.Mock).mockReturnValue({ insert: mockInsert });
      (supabase.rpc as jest.Mock) = mockRpc;

      await incrementBlipViews('blip-123');

      expect(mockInsert).not.toHaveBeenCalled();
      expect(mockRpc).not.toHaveBeenCalled();
    });
  });

  describe('getUserBlips', () => {
    it('should fetch current user blips', async () => {
      const mockUser = { id: 'user-123' };
      const mockBlips = [
        {
          id: 'blip-1',
          user_id: 'user-123',
          title: 'Blip 1',
          created_at: '2024-01-02T00:00:00Z',
        },
        {
          id: 'blip-2',
          user_id: 'user-123',
          title: 'Blip 2',
          created_at: '2024-01-01T00:00:00Z',
        },
      ];

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      const mockOrder = jest.fn().mockResolvedValue({
        data: mockBlips,
        error: null,
      });
      const mockEq = jest.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
      });

      const result = await getUserBlips();

      expect(supabase.from).toHaveBeenCalledWith('blips');
      expect(mockEq).toHaveBeenCalledWith('user_id', 'user-123');
      expect(mockOrder).toHaveBeenCalledWith('created_at', { ascending: false });
      expect(result).toEqual(mockBlips);
    });

    it('should fetch specific user blips', async () => {
      const mockBlips = [{ id: 'blip-1', user_id: 'other-user' }];

      const mockOrder = jest.fn().mockResolvedValue({
        data: mockBlips,
        error: null,
      });
      const mockEq = jest.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
      });

      const result = await getUserBlips('other-user');

      expect(mockEq).toHaveBeenCalledWith('user_id', 'other-user');
      expect(result).toEqual(mockBlips);
    });

    it('should return empty array when no user is authenticated', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      const result = await getUserBlips();

      expect(result).toEqual([]);
    });

    it('should return empty array on error', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      const mockOrder = jest.fn().mockResolvedValue({
        data: null,
        error: { message: 'Database error' },
      });
      const mockEq = jest.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEq });
      (supabase.from as jest.Mock).mockReturnValue({
        select: mockSelect,
      });

      const result = await getUserBlips();

      expect(result).toEqual([]);
    });
  });

  describe('toggleLike', () => {
    it('should like a blip when not already liked', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock check for existing like (none found)
      const mockSingleCheck = jest.fn().mockResolvedValue({
        data: null,
        error: null,
      });
      const mockEqUser = jest.fn().mockReturnValue({ single: mockSingleCheck });
      const mockEqBlip = jest.fn().mockReturnValue({ eq: mockEqUser });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEqBlip });

      // Mock insert like
      const mockInsert = jest.fn().mockResolvedValue({
        error: null,
      });

      // Mock getting blip owner
      const mockBlipSingle = jest.fn().mockResolvedValue({
        data: { user_id: 'blip-owner-123' },
        error: null,
      });
      const mockBlipEq = jest.fn().mockReturnValue({ single: mockBlipSingle });
      const mockBlipSelect = jest.fn().mockReturnValue({ eq: mockBlipEq });

      // Mock getting liker username
      const mockUserSingle = jest.fn().mockResolvedValue({
        data: { username: 'testuser' },
        error: null,
      });
      const mockUserEq = jest.fn().mockReturnValue({ single: mockUserSingle });
      const mockUserSelect = jest.fn().mockReturnValue({ eq: mockUserEq });

      (supabase.from as jest.Mock)
        .mockReturnValueOnce({ select: mockSelect }) // Check existing like
        .mockReturnValueOnce({ insert: mockInsert }) // Insert like
        .mockReturnValueOnce({ select: mockBlipSelect }) // Get blip owner
        .mockReturnValueOnce({ select: mockUserSelect }); // Get liker username

      const result = await toggleLike('blip-123');

      expect(mockInsert).toHaveBeenCalledWith([
        {
          blip_id: 'blip-123',
          user_id: 'user-123',
        },
      ]);
      expect(result).toBe(true);
    });

    it('should unlike a blip when already liked', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock check for existing like (found)
      const mockSingleCheck = jest.fn().mockResolvedValue({
        data: { id: 'like-123' },
        error: null,
      });
      const mockEqUser = jest.fn().mockReturnValue({ single: mockSingleCheck });
      const mockEqBlip = jest.fn().mockReturnValue({ eq: mockEqUser });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEqBlip });

      // Mock delete like
      const mockEqUserDelete = jest.fn().mockResolvedValue({
        error: null,
      });
      const mockEqBlipDelete = jest.fn().mockReturnValue({ eq: mockEqUserDelete });
      const mockDelete = jest.fn().mockReturnValue({ eq: mockEqBlipDelete });

      (supabase.from as jest.Mock)
        .mockReturnValueOnce({ select: mockSelect }) // Check existing like
        .mockReturnValueOnce({ delete: mockDelete }); // Delete like

      const result = await toggleLike('blip-123');

      expect(mockDelete).toHaveBeenCalled();
      expect(result).toBe(false);
    });

    it('should throw error when user is not authenticated', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      await expect(toggleLike('blip-123')).rejects.toThrow('User not authenticated');
    });

    it('should not send notification when liking own blip', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock check for existing like
      const mockSingleCheck = jest.fn().mockResolvedValue({ data: null, error: null });
      const mockEqUser = jest.fn().mockReturnValue({ single: mockSingleCheck });
      const mockEqBlip = jest.fn().mockReturnValue({ eq: mockEqUser });
      const mockSelect = jest.fn().mockReturnValue({ eq: mockEqBlip });

      // Mock insert like
      const mockInsert = jest.fn().mockResolvedValue({ error: null });

      // Mock getting blip owner (same as liker)
      const mockBlipSingle = jest.fn().mockResolvedValue({
        data: { user_id: 'user-123' },
        error: null,
      });
      const mockBlipEq = jest.fn().mockReturnValue({ single: mockBlipSingle });
      const mockBlipSelect = jest.fn().mockReturnValue({ eq: mockBlipEq });

      (supabase.from as jest.Mock)
        .mockReturnValueOnce({ select: mockSelect })
        .mockReturnValueOnce({ insert: mockInsert })
        .mockReturnValueOnce({ select: mockBlipSelect });

      const { sendBlipLikeNotification } = require('../notifications');

      await toggleLike('blip-123');

      // Should not send notification for own blip
      expect(sendBlipLikeNotification).not.toHaveBeenCalled();
    });
  });

  describe('getBlipLikes', () => {
    it('should return like count and user like status', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      // Mock count query
      const mockEqCount = jest.fn().mockResolvedValue({
        count: 5,
        error: null,
      });
      const mockSelectCount = jest.fn().mockReturnValue({ eq: mockEqCount });

      // Mock user like check
      const mockSingle = jest.fn().mockResolvedValue({
        data: { id: 'like-123' },
        error: null,
      });
      const mockEqUser = jest.fn().mockReturnValue({ single: mockSingle });
      const mockEqBlip = jest.fn().mockReturnValue({ eq: mockEqUser });
      const mockSelectUser = jest.fn().mockReturnValue({ eq: mockEqBlip });

      (supabase.from as jest.Mock)
        .mockReturnValueOnce({ select: mockSelectCount }) // Count query
        .mockReturnValueOnce({ select: mockSelectUser }); // User like check

      const result = await getBlipLikes('blip-123');

      expect(result).toEqual({ count: 5, isLiked: true });
    });

    it('should return isLiked false when user has not liked', async () => {
      const mockUser = { id: 'user-123' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      const mockEqCount = jest.fn().mockResolvedValue({
        count: 3,
        error: null,
      });
      const mockSelectCount = jest.fn().mockReturnValue({ eq: mockEqCount });

      const mockSingle = jest.fn().mockResolvedValue({
        data: null,
        error: null,
      });
      const mockEqUser = jest.fn().mockReturnValue({ single: mockSingle });
      const mockEqBlip = jest.fn().mockReturnValue({ eq: mockEqUser });
      const mockSelectUser = jest.fn().mockReturnValue({ eq: mockEqBlip });

      (supabase.from as jest.Mock)
        .mockReturnValueOnce({ select: mockSelectCount })
        .mockReturnValueOnce({ select: mockSelectUser });

      const result = await getBlipLikes('blip-123');

      expect(result).toEqual({ count: 3, isLiked: false });
    });

    it('should return isLiked false when user is not authenticated', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      const mockEqCount = jest.fn().mockResolvedValue({
        count: 2,
        error: null,
      });
      const mockSelectCount = jest.fn().mockReturnValue({ eq: mockEqCount });

      (supabase.from as jest.Mock).mockReturnValueOnce({ select: mockSelectCount });

      const result = await getBlipLikes('blip-123');

      expect(result).toEqual({ count: 2, isLiked: false });
    });

    it('should return default values on error', async () => {
      (supabase.auth.getUser as jest.Mock).mockRejectedValue(
        new Error('Network error')
      );

      const result = await getBlipLikes('blip-123');

      expect(result).toEqual({ count: 0, isLiked: false });
    });
  });
});
