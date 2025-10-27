import { supabase } from '../supabase';
import { logger } from '../utils/logger';

/**
 * Sign in anonymously for MVP
 * This allows users to use the app without creating an account
 */
export async function signInAnonymously(): Promise<string | null> {
  try {
    // Check if already authenticated
    const { data: { session } } = await supabase.auth.getSession();

    if (session) {
      return session.user.id;
    }

    // Sign in anonymously
    const { data, error } = await supabase.auth.signInAnonymously();

    if (error) {
      logger.error('Error signing in anonymously:', error);
      throw error;
    }

    if (data.user) {
      // Create user profile in public.users table
      await createUserProfile(data.user.id, `user_${data.user.id.slice(0, 8)}`);
      return data.user.id;
    }

    return null;
  } catch (error) {
    logger.error('Error in signInAnonymously:', error);
    return null;
  }
}

/**
 * Create user profile in public.users table
 */
export async function createUserProfile(
  userId: string,
  username: string,
  email?: string
): Promise<boolean> {
  try {
    const { error } = await supabase.from('users').insert([
      {
        id: userId,
        username: username,
        display_name: username,
        email: email || null,
      },
    ]);

    if (error) {
      // Ignore duplicate key errors (user already exists)
      if (error.code === '23505') {
        return true;
      }
      logger.error('Error creating user profile:', error);
      return false;
    }

    return true;
  } catch (error) {
    logger.error('Error in createUserProfile:', error);
    return false;
  }
}

/**
 * Get current user ID
 */
export async function getCurrentUserId(): Promise<string | null> {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    return user?.id || null;
  } catch (error) {
    logger.error('Error getting current user:', error);
    return null;
  }
}

/**
 * Sign out
 * CRITICAL: Clear push token to prevent self-notification bug when switching accounts
 */
export async function signOut(): Promise<void> {
  try {
    // Get current user before signing out
    const { data: { user } } = await supabase.auth.getUser();

    // Clear push token to prevent notifications going to wrong user
    if (user) {
      try {
        await supabase
          .from('users')
          .update({ push_token: null })
          .eq('id', user.id);

        logger.log('Push token cleared for user:', user.id);
      } catch (tokenError) {
        logger.error('Error clearing push token (non-critical):', tokenError);
        // Continue with sign out even if token clearing fails
      }
    }

    // Proceed with sign out
    await supabase.auth.signOut();
  } catch (error) {
    logger.error('Error signing out:', error);
  }
}

/**
 * Check if user is authenticated
 */
export async function isAuthenticated(): Promise<boolean> {
  try {
    const { data: { session } } = await supabase.auth.getSession();
    return !!session;
  } catch (error) {
    logger.error('Error checking authentication:', error);
    return false;
  }
}
