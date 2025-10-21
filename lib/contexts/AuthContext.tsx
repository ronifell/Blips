import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { AppState, AppStateStatus, View, ActivityIndicator, StyleSheet } from 'react-native';
import { supabase } from '../supabase';
import { registerForPushNotificationsAsync } from '../services/notifications';
import { logger } from '../utils/logger';

interface UserProfile {
  username: string;
  avatar_url: string | null;
  is_admin: boolean;
  is_verified: boolean;
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  userProfile: UserProfile | null;
  isLoading: boolean;
  isBypassed: boolean;
  isAdmin: boolean;
  setBypass: (bypassed: boolean) => void;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  userProfile: null,
  isLoading: true,
  isBypassed: false,
  isAdmin: false,
  setBypass: () => {},
  refreshSession: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBypassed, setIsBypassed] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const appState = useRef(AppState.currentState);
  const currentSessionIdRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  const sessionRefreshInProgressRef = useRef(false);

  // OPTIMIZED: Load FULL user profile data on startup (username, avatar, admin status, verified)
  // This prevents every screen from making separate database queries
  const loadUserProfile = async (userId: string): Promise<boolean> => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('username, avatar_url, is_admin, is_verified')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        logger.error('❌ [AuthContext] Error loading user profile:', error);
        if (isMountedRef.current) {
          setIsAdmin(false);
          setUserProfile(null);
        }
        return false;
      }

      if (!data) {
        logger.warn('⚠️ [AuthContext] No user profile found - user record missing in users table');
        if (isMountedRef.current) {
          setIsAdmin(false);
          setUserProfile(null);
        }
        return false;
      }

      logger.log('👤 [AuthContext] User profile loaded:', data.username, 'Admin:', data?.is_admin || false);
      if (isMountedRef.current) {
        setIsAdmin(data?.is_admin || false);
        setUserProfile({
          username: data.username,
          avatar_url: data.avatar_url,
          is_admin: data.is_admin || false,
          is_verified: data.is_verified || false,
        });
      }
      return true;
    } catch (error) {
      logger.error('❌ [AuthContext] Failed to load user profile:', error);
      if (isMountedRef.current) {
        setIsAdmin(false);
        setUserProfile(null);
      }
      return false;
    }
  };

  /**
   * IMPROVED: Refresh session with proper error handling and race condition prevention
   */
  const refreshSession = async (): Promise<void> => {
    if (sessionRefreshInProgressRef.current) {
      logger.log('⏳ [AuthContext] Session refresh already in progress, skipping');
      return;
    }

    try {
      sessionRefreshInProgressRef.current = true;
      logger.log('🔄 [AuthContext] Refreshing session...');

      // Add timeout to prevent indefinite hanging (10 second timeout)
      const refreshPromise = supabase.auth.refreshSession();
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Session refresh timeout')), 10000)
      );

      const { data: { session: refreshedSession }, error } = await Promise.race([
        refreshPromise,
        timeoutPromise
      ]).catch((err) => {
        if (err.message === 'Session refresh timeout') {
          logger.warn('⏱️ [AuthContext] Session refresh timed out after 10s');
        }
        throw err;
      });

      if (!isMountedRef.current) {
        logger.log('⚠️ [AuthContext] Component unmounted during refresh, aborting');
        return;
      }

      if (error || !refreshedSession) {
        logger.error('❌ [AuthContext] Session refresh failed:', error?.message);
        logger.log('🔄 [AuthContext] Signing out and clearing invalid session...');

        // Session is invalid, clear it
        await supabase.auth.signOut();
        currentSessionIdRef.current = null;
        setSession(null);
        setUser(null);
        setIsAdmin(false);

        logger.log('✅ [AuthContext] Invalid session cleared');
        return;
      }

      logger.log('✅ [AuthContext] Session refreshed successfully');
      currentSessionIdRef.current = refreshedSession.user.id;
      setSession(refreshedSession);
      setUser(refreshedSession.user);

      // Load user profile in background (non-blocking)
      loadUserProfile(refreshedSession.user.id);

      // Register for push notifications (non-blocking)
      registerForPushNotificationsAsync(refreshedSession.user.id);
    } catch (error) {
      logger.error('❌ [AuthContext] Unexpected error during session refresh:', error);
    } finally {
      sessionRefreshInProgressRef.current = false;
    }
  };

  /**
   * IMPROVED: Initialize auth with proper sequencing and error handling
   * FIXED: Add 3-second safety timeout to prevent black screen on slow networks
   */
  useEffect(() => {
    isMountedRef.current = true;
    logger.log('🔐 [AuthContext] Initializing auth...');

    let authSubscription: { unsubscribe: () => void } | null = null;
    let safetyTimeoutId: NodeJS.Timeout | null = null;

    const initializeAuth = async () => {
      try {
        // Safety timeout: Force show app after 3 seconds regardless of auth state
        // This prevents indefinite black screens on slow networks or errors
        safetyTimeoutId = setTimeout(() => {
          if (!isMountedRef.current) return;
          logger.warn('⏱️ [AuthContext] Safety timeout reached (3s), showing app anyway');
          setIsReady(true);
          setIsLoading(false);
        }, 3000);

        // Step 1: Get initial session
        const { data: { session: initialSession }, error } = await supabase.auth.getSession();

        logger.log('🔐 [AuthContext] Initial session loaded:', initialSession ? 'FOUND' : 'NOT FOUND');

        if (error) {
          logger.error('❌ [AuthContext] Error loading session:', error);
        }

        if (!isMountedRef.current) return;

        // Clear safety timeout since we got a response
        if (safetyTimeoutId) {
          clearTimeout(safetyTimeoutId);
          safetyTimeoutId = null;
        }

        // Step 2: Update state (only if mounted)
        currentSessionIdRef.current = initialSession?.user?.id || null;
        setSession(initialSession);
        setUser(initialSession?.user ?? null);
        setIsReady(true);
        setIsLoading(false); // Set loading to false immediately - don't block UI

        // Step 3: If we have a session, validate it in background (non-blocking)
        if (initialSession) {
          logger.log('🔐 [AuthContext] Validating stored session in background...');
          // Don't await - let session refresh happen in background
          refreshSession().catch((error) => {
            logger.warn('⚠️ [AuthContext] Background session validation failed, continuing with existing session:', error.message);
            // App will continue to work with existing session
          });
        }

        logger.log('🔐 [AuthContext] Auth initialization complete (session refresh in background)');
      } catch (error) {
        logger.error('❌ [AuthContext] Fatal error during auth initialization:', error);
        if (isMountedRef.current) {
          setIsLoading(false);
          setIsReady(true);
        }
      }
    };

    // Initialize auth
    initializeAuth();

    // Step 5: Set up auth state change listener
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, newSession) => {
      if (!isMountedRef.current) return;

      const newSessionId = newSession?.user?.id || null;
      logger.log('🔐 [AuthContext] Auth state changed:', event, newSessionId || 'null');

      // Skip duplicate events for the same session
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        if (newSessionId === currentSessionIdRef.current) {
          logger.log(`   ↳ Skipping ${event} (already handled)`);
          return;
        }
      }

      logger.log('   ↳ Processing new session');
      currentSessionIdRef.current = newSessionId;

      setSession(newSession);
      setUser(newSession?.user ?? null);
      setIsLoading(false);

      // Load user profile including admin status
      if (newSession?.user) {
        await loadUserProfile(newSession.user.id);

        // Register for push notifications in background (non-blocking)
        registerForPushNotificationsAsync(newSession.user.id);
      } else {
        setIsAdmin(false);
        setUserProfile(null);
      }
    });

    authSubscription = subscription;

    // Cleanup
    return () => {
      isMountedRef.current = false;
      if (safetyTimeoutId) {
        clearTimeout(safetyTimeoutId);
      }
      authSubscription?.unsubscribe();
      logger.log('🔐 [AuthContext] Cleaned up auth subscription');
    };
  }, []);

  /**
   * Refresh session when app comes to foreground (non-blocking)
   */
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState: AppStateStatus) => {
      if (!isMountedRef.current) return;

      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        logger.log('🔐 [AuthContext] App came to foreground, refreshing session in background...');
        // Don't await - let app continue loading while refresh happens in background
        refreshSession().catch((error) => {
          logger.warn('⚠️ [AuthContext] Background session refresh failed, continuing with existing session:', error.message);
          // App will continue to work with existing session
        });
      }
      appState.current = nextAppState;
    });

    return () => {
      subscription.remove();
    };
  }, []);

  const setBypass = (bypassed: boolean) => {
    setIsBypassed(bypassed);
  };

  // Show loading screen while auth is initializing
  // This prevents black screen and provides visual feedback
  if (!isReady) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#FF4D00" />
      </View>
    );
  }

  return (
    <AuthContext.Provider value={{
      session,
      user,
      userProfile,
      isLoading,
      isBypassed,
      isAdmin,
      setBypass,
      refreshSession
    }}>
      {children}
    </AuthContext.Provider>
  );
}

const styles = StyleSheet.create({
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#1A1A1A', // Match dark theme background
  },
});

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
