import { useEffect, useState, useRef } from 'react';
import { supabase } from '../supabase';
import { logger } from '../utils/logger';
import { useSubscriptionManager } from './useSubscriptionManager';

export interface BanStatus {
  isBanned: boolean;
  userId: string | null;
  username: string | null;
}

/**
 * IMPROVED: Use ban check hook with proper cleanup and error handling
 *
 * Changes from original:
 * 1. Uses subscription manager to prevent memory leaks
 * 2. Properly handles all async operations with mounted checks
 * 3. Prevents race conditions with ref-based state
 * 4. Better error handling and logging
 */
export function useBanCheck() {
  const [banStatus, setBanStatus] = useState<BanStatus>({
    isBanned: false,
    userId: null,
    username: null,
  });
  const [isChecking, setIsChecking] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(0);

  const subManager = useSubscriptionManager();
  const currentUserIdRef = useRef<string | null>(null);
  const isCheckingRef = useRef(false);

  const checkBanStatus = async (): Promise<string | null> => {
    // Prevent concurrent checks
    if (isCheckingRef.current) {
      logger.log('⏳ [BanCheck] Check already in progress, skipping');
      return currentUserIdRef.current;
    }

    try {
      isCheckingRef.current = true;
      if (subManager.isMounted()) setIsChecking(true);

      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!subManager.isMounted()) return null;

      if (!user) {
        setBanStatus({ isBanned: false, userId: null, username: null });
        setIsChecking(false);
        return null;
      }

      // Check if user is banned
      const { data: userData, error } = await supabase
        .from('users')
        .select('is_banned, username')
        .eq('id', user.id)
        .maybeSingle();

      if (!subManager.isMounted()) return null;

      if (error) {
        logger.error('❌ [BanCheck] Error checking ban status:', error);
        setIsChecking(false);
        return null;
      }

      // If user doesn't exist yet (brand new signup), treat as not banned
      if (!userData) {
        logger.log('ℹ️ [BanCheck] User profile not found yet (new signup), treating as not banned');
        setBanStatus({ isBanned: false, userId: user.id, username: null });
        setIsChecking(false);
        return user.id;
      }

      // Update ban status
      setBanStatus({
        isBanned: userData.is_banned || false,
        userId: user.id,
        username: userData.username,
      });

      if (userData.is_banned) {
        logger.log('🚫 [BanCheck] User is banned');
      }

      setIsChecking(false);
      return user.id;
    } catch (error) {
      logger.error('❌ [BanCheck] Error in ban check:', error);
      if (subManager.isMounted()) setIsChecking(false);
      return null;
    } finally {
      isCheckingRef.current = false;
    }
  };

  const setupRealtimeSubscription = async (userId: string) => {
    if (!subManager.isMounted()) return;

    logger.log('📡 [BanCheck] Setting up realtime ban detection for user:', userId);

    const channel = supabase
      .channel(`user_ban_changes_${userId}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'users',
          filter: `id=eq.${userId}`,
        },
        async (payload) => {
          if (!subManager.isMounted()) return;

          logger.log('📡 [BanCheck] REALTIME: Ban status changed!', payload);
          const newData = payload.new as any;

          if (newData.is_banned) {
            logger.log('🚫 [BanCheck] REALTIME: User was just banned!');

            setBanStatus({
              isBanned: true,
              userId: userId,
              username: newData.username,
            });
          } else {
            logger.log('✅ [BanCheck] REALTIME: User was unbanned!');
            setBanStatus({
              isBanned: false,
              userId: userId,
              username: newData.username,
            });
          }
        }
      )
      .subscribe((status) => {
        logger.log('📡 [BanCheck] Realtime subscription status:', status);
      });

    subManager.addSubscription(channel, `ban-check-${userId}`);
  };

  useEffect(() => {
    const initialize = async () => {
      // Initial check
      const userId = await checkBanStatus();
      currentUserIdRef.current = userId;

      // Setup real-time subscription if user exists
      if (userId && subManager.isMounted()) {
        await setupRealtimeSubscription(userId);
      }
    };

    initialize();

    // Listen for auth state changes
    const { data: authData } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (!subManager.isMounted()) return;

      logger.log('🔐 [BanCheck] Auth state changed:', event);

      if (event === 'SIGNED_IN' && session?.user) {
        logger.log('🔐 [BanCheck] User signed in, setting up ban monitoring');
        const userId = await checkBanStatus();
        currentUserIdRef.current = userId;

        if (userId) {
          await setupRealtimeSubscription(userId);
        }
      } else if (event === 'SIGNED_OUT') {
        logger.log('🔐 [BanCheck] User signed out, cleaning up');
        setBanStatus({ isBanned: false, userId: null, username: null });
        setIsChecking(false);
        currentUserIdRef.current = null;
        await subManager.cleanup();
      }
    });

    // Cleanup handled by useSubscriptionManager + this cleanup function
    return () => {
      authData.subscription.unsubscribe();
    };
  }, [manualRefresh]);

  // Manual refresh function for "Refresh Status" button
  const refreshBanStatus = () => {
    logger.log('🔄 [BanCheck] Manual refresh triggered');
    setManualRefresh(prev => prev + 1);
  };

  return {
    banStatus,
    isChecking,
    refreshBanStatus,
    subscriptionCount: subManager.subscriptionCount(),
  };
}
