import { supabase } from '../supabase';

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
      console.error('Error signing in anonymously:', error);
      throw error;
    }

    if (data.user) {
      // Create user profile in public.users table
      await createUserProfile(data.user.id, `user_${data.user.id.slice(0, 8)}`);
      return data.user.id;
    }

    return null;
  } catch (error) {
    console.error('Error in signInAnonymously:', error);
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
      console.error('Error creating user profile:', error);
      return false;
    }

    return true;
  } catch (error) {
    console.error('Error in createUserProfile:', error);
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
    console.error('Error getting current user:', error);
    return null;
  }
}

/**
 * Sign out
 */
export async function signOut(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch (error) {
    console.error('Error signing out:', error);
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
    console.error('Error checking authentication:', error);
    return false;
  }
}
