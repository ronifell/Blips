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
  // CRITICAL FIX: Added 5-second timeout to prevent hanging on slow database queries
  const loadUserProfile = async (userId: string): Promise<boolean> => {
    try {
      // Add 5-second timeout to user profile query
      const profilePromise = supabase
        .from('users')
        .select('username, avatar_url, is_admin, is_verified')
        .eq('id', userId)
        .maybeSingle();

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Profile query timeout')), 5000)
      );

      const { data, error } = await Promise.race([
        profilePromise,
        timeoutPromise
      ]);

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
    } catch (error: any) {
      if (error.message === 'Profile query timeout') {
        logger.error('❌ [AuthContext] Profile query timed out after 5s');
      } else {
        logger.error('❌ [AuthContext] Failed to load user profile:', error);
      }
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
        // Step 1: Get initial session (with quick 5-second timeout)
        const getSessionPromise = supabase.auth.getSession();
        const getSessionTimeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error('getSession timeout')), 5000)
        );

        let initialSession = null;
        try {
          const { data: { session }, error } = await Promise.race([
            getSessionPromise,
            getSessionTimeout
          ]);

          if (error) {
            logger.error('❌ [AuthContext] Error loading session:', error);
          }
          initialSession = session;
        } catch (error) {
          logger.warn('⏱️ [AuthContext] getSession timed out after 5s, showing app without session');
          initialSession = null;
        }

        logger.log('🔐 [AuthContext] Initial session loaded:', initialSession ? 'FOUND' : 'NOT FOUND');

        if (!isMountedRef.current) return;

        // Step 2: If we have a session, validate it BEFORE showing app
        // CRITICAL FIX: This prevents "void profile" issue where expired session loads
        if (initialSession) {
          logger.log('🔐 [AuthContext] Found stored session, validating before showing app...');

          // Set safety timeout ONLY for session validation (15 seconds)
          // This is longer than refreshSession timeout (10s) to ensure refresh completes
          safetyTimeoutId = setTimeout(() => {
            if (!isMountedRef.current) return;
            logger.warn('⏱️ [AuthContext] Session validation timeout (15s), clearing session and showing app');
            // If we hit this, session is invalid - clear it
            currentSessionIdRef.current = null;
            setSession(null);
            setUser(null);
            setUserProfile(null);
            setIsAdmin(false);
            setIsReady(true);
            setIsLoading(false);
          }, 15000);

          // BLOCKING: Wait for session refresh to complete before showing app
          // This ensures we don't show expired sessions that cause "void profile"
          await refreshSession();

          // Clear safety timeout - validation completed successfully
          if (safetyTimeoutId) {
            clearTimeout(safetyTimeoutId);
            safetyTimeoutId = null;
          }

          if (!isMountedRef.current) return;

          logger.log('🔐 [AuthContext] Session validation complete, showing app');
        } else {
          logger.log('🔐 [AuthContext] No session found, showing app');
          // No session, update state immediately
          currentSessionIdRef.current = null;
          setSession(null);
          setUser(null);
        }

        // Step 3: Show app after session is validated (or if no session exists)
        setIsReady(true);
        setIsLoading(false);

        logger.log('🔐 [AuthContext] Auth initialization complete');
      } catch (error) {
        logger.error('❌ [AuthContext] Fatal error during auth initialization:', error);
        if (isMountedRef.current) {
          // Clear any invalid session on fatal error
          currentSessionIdRef.current = null;
          setSession(null);
          setUser(null);
          setUserProfile(null);
          setIsAdmin(false);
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

      // Load user profile including admin status (NON-BLOCKING to prevent login hangs)
      // CRITICAL FIX: Removed await to prevent blocking auth state changes during login
      if (newSession?.user) {
        loadUserProfile(newSession.user.id);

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
   * Refresh session when app comes to foreground
   * NOTE: refreshSession() handles all timeout/error logic and state clearing internally
   */
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState: AppStateStatus) => {
      if (!isMountedRef.current) return;

      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        logger.log('🔐 [AuthContext] App came to foreground, refreshing session...');

        // Only refresh if we have a session
        if (session) {
          // Call refreshSession - it handles all validation, timeout, and cleanup internally
          // No need to show loading spinner or manually clear state
          await refreshSession();
        }
      }
      appState.current = nextAppState;
    });

    return () => {
      subscription.remove();
    };
  }, [session]);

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
