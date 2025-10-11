import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { AppState, AppStateStatus } from 'react-native';
import { supabase } from '../supabase';
import { registerForPushNotificationsAsync } from '../services/notifications';
import { logger } from '../utils/logger';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isBypassed: boolean;
  isAdmin: boolean;
  setBypass: (bypassed: boolean) => void;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  isLoading: true,
  isBypassed: false,
  isAdmin: false,
  setBypass: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBypassed, setIsBypassed] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const appState = useRef(AppState.currentState);
  const currentSessionIdRef = useRef<string | null>(null);

  // Load user profile data including admin status
  const loadUserProfile = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('users')
        .select('is_admin')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        logger.error('❌ [AuthContext] Error loading user profile:', error);
        setIsAdmin(false);
        return;
      }

      if (!data) {
        logger.warn('⚠️ [AuthContext] No user profile found - user record missing in users table');
        setIsAdmin(false);
        return;
      }

      logger.log('👤 [AuthContext] User profile loaded. Admin status:', data?.is_admin || false);
      setIsAdmin(data?.is_admin || false);
    } catch (error) {
      logger.error('❌ [AuthContext] Failed to load user profile:', error);
      setIsAdmin(false);
    }
  };

  useEffect(() => {
    logger.log('🔐 [AuthContext] Initializing auth...');

    // Get initial session
    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      logger.log('🔐 [AuthContext] Initial session loaded from storage:', session ? 'FOUND' : 'NOT FOUND');

      if (error) {
        logger.error('❌ [AuthContext] Error loading session:', error);
      }

      // Move ALL state updates to next tick to avoid updating during render
      setTimeout(() => {
        currentSessionIdRef.current = session?.user?.id || null;
        setSession(session);
        setUser(session?.user ?? null);
        setIsReady(true);

        // Then update loading state after children have had time to mount
        setTimeout(() => {
          setIsLoading(false);
          logger.log('🔐 [AuthContext] Auth initialization complete (UI unblocked)');
        }, 100);
      }, 0);

      // If we have a session, validate and load profile in background
      if (session) {
        logger.log('🔐 [AuthContext] Found stored session, validating in background...');
        logger.log('   User ID:', session.user.id);
        logger.log('   Expires at:', new Date(session.expires_at! * 1000).toLocaleString());

        // Do these operations in background (non-blocking)
        (async () => {
          // Validate session by refreshing
          const { data: { session: refreshedSession }, error: refreshError } = await supabase.auth.refreshSession();

          if (refreshError || !refreshedSession) {
            logger.error('❌ [AuthContext] Session validation FAILED - session is invalid/expired');
            logger.error('   Error:', refreshError?.message);
            logger.log('🔄 [AuthContext] Signing out and clearing invalid session...');

            // Session is invalid, clear it
            await supabase.auth.signOut();
            currentSessionIdRef.current = null;
            setSession(null);
            setUser(null);

            logger.log('✅ [AuthContext] Invalid session cleared. User will be redirected to login.');
          } else {
            logger.log('✅ [AuthContext] Session validated successfully!');
            currentSessionIdRef.current = refreshedSession.user.id;
            setSession(refreshedSession);
            setUser(refreshedSession.user);

            // Load user profile including admin status (non-blocking)
            loadUserProfile(refreshedSession.user.id).catch(err => {
              logger.error('Failed to load user profile:', err);
            });

            // Register for push notifications (non-blocking)
            registerForPushNotificationsAsync(refreshedSession.user.id);
          }
        })();
      } else {
        logger.log('ℹ️ [AuthContext] No stored session found. User needs to login.');
      }
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      const newSessionId = session?.user?.id || null;

      logger.log('🔐 [AuthContext] Auth state changed:', event, newSessionId || 'null');

      // Skip INITIAL_SESSION and TOKEN_REFRESHED during initial load
      // We already handle session loading via getSession() above
      if (event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED') {
        // Only skip if this is the same session we already have
        if (newSessionId === currentSessionIdRef.current) {
          logger.log(`   ↳ Skipping ${event} (already handled)`);
          return;
        }
      }

      logger.log('   ↳ Processing new session');
      currentSessionIdRef.current = newSessionId;

      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);

      // Load user profile including admin status
      if (session?.user) {
        await loadUserProfile(session.user.id);

        // Register for push notifications in background (non-blocking)
        registerForPushNotificationsAsync(session.user.id);
      } else {
        setIsAdmin(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Refresh session when app comes to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        logger.log('🔐 [AuthContext] App came to foreground, refreshing session...');

        // Refresh the session
        const { data: { session: refreshedSession }, error } = await supabase.auth.refreshSession();

        if (error) {
          logger.error('❌ [AuthContext] Failed to refresh session:', error);
        } else if (refreshedSession) {
          logger.log('✅ [AuthContext] Session refreshed successfully');
          currentSessionIdRef.current = refreshedSession.user.id;
          setSession(refreshedSession);
          setUser(refreshedSession.user);
        } else {
          logger.log('⚠️ [AuthContext] No session to refresh');
          currentSessionIdRef.current = null;
        }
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

  // Don't render children until auth is ready to prevent mounting errors
  if (!isReady) {
    return null;
  }

  return (
    <AuthContext.Provider value={{ session, user, isLoading, isBypassed, isAdmin, setBypass }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
