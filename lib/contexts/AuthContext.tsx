import React, { createContext, useContext, useEffect, useState, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { AppState, AppStateStatus } from 'react-native';
import { supabase } from '../supabase';
import { registerForPushNotificationsAsync } from '../services/notifications';

interface AuthContextType {
  session: Session | null;
  user: User | null;
  isLoading: boolean;
  isBypassed: boolean;
  setBypass: (bypassed: boolean) => void;
}

const AuthContext = createContext<AuthContextType>({
  session: null,
  user: null,
  isLoading: true,
  isBypassed: false,
  setBypass: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isBypassed, setIsBypassed] = useState(false);
  const appState = useRef(AppState.currentState);

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      console.log('🔐 [AuthContext] Initial session loaded:', session?.user?.id || 'null');
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);

      // Register for push notifications if logged in
      if (session?.user) {
        await registerForPushNotificationsAsync(session.user.id);
      }
    });

    // Listen for auth changes
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('🔐 [AuthContext] Auth state changed:', event, session?.user?.id || 'null');
      setSession(session);
      setUser(session?.user ?? null);
      setIsLoading(false);

      // Register for push notifications on login
      if (session?.user) {
        await registerForPushNotificationsAsync(session.user.id);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  // Refresh session when app comes to foreground
  useEffect(() => {
    const subscription = AppState.addEventListener('change', async (nextAppState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        console.log('🔐 [AuthContext] App came to foreground, refreshing session...');

        // Refresh the session
        const { data: { session: refreshedSession }, error } = await supabase.auth.refreshSession();

        if (error) {
          console.error('❌ [AuthContext] Failed to refresh session:', error);
        } else if (refreshedSession) {
          console.log('✅ [AuthContext] Session refreshed successfully');
          setSession(refreshedSession);
          setUser(refreshedSession.user);
        } else {
          console.log('⚠️ [AuthContext] No session to refresh');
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

  return (
    <AuthContext.Provider value={{ session, user, isLoading, isBypassed, setBypass }}>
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
