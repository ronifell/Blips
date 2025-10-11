import { signInAnonymously, getCurrentUserId, isAuthenticated } from '../auth';
import { supabase } from '../../supabase';

// Mock supabase
jest.mock('../../supabase');

describe('Auth Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('signInAnonymously', () => {
    it('should sign in anonymously and return user ID', async () => {
      const mockUser = { id: 'test-user-id' };

      // Mock getSession to return null (not already authenticated)
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      // Mock signInAnonymously to return user
      (supabase.auth.signInAnonymously as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser, session: { user: mockUser } },
        error: null,
      });

      // Mock createUserProfile (from().insert())
      const mockInsert = jest.fn().mockResolvedValue({ error: null });
      (supabase.from as jest.Mock).mockReturnValue({
        insert: mockInsert,
      });

      const userId = await signInAnonymously();

      expect(supabase.auth.signInAnonymously).toHaveBeenCalled();
      expect(userId).toBe('test-user-id');
    });

    it('should return null when sign in fails', async () => {
      const mockError = new Error('Sign in failed');

      // Mock getSession to return null
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      // Mock signInAnonymously to return error
      (supabase.auth.signInAnonymously as jest.Mock).mockResolvedValueOnce({
        data: { user: null, session: null },
        error: mockError,
      });

      const userId = await signInAnonymously();

      expect(userId).toBeNull();
    });
  });

  describe('getCurrentUserId', () => {
    it('should return current user ID when authenticated', async () => {
      const mockUser = { id: 'test-user-id' };

      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: mockUser },
        error: null,
      });

      const userId = await getCurrentUserId();

      expect(userId).toBe('test-user-id');
    });

    it('should return null when not authenticated', async () => {
      (supabase.auth.getUser as jest.Mock).mockResolvedValueOnce({
        data: { user: null },
        error: null,
      });

      const userId = await getCurrentUserId();

      expect(userId).toBeNull();
    });
  });

  describe('isAuthenticated', () => {
    it('should return true when user is authenticated', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: { user: { id: 'test' } } },
        error: null,
      });

      const result = await isAuthenticated();

      expect(result).toBe(true);
    });

    it('should return false when user is not authenticated', async () => {
      (supabase.auth.getSession as jest.Mock).mockResolvedValueOnce({
        data: { session: null },
        error: null,
      });

      const result = await isAuthenticated();

      expect(result).toBe(false);
    });
  });
});
