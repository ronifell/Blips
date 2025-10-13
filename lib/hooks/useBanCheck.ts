import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import { logger } from '../utils/logger';

export interface BanStatus {
  isBanned: boolean;
  userId: string | null;
  username: string | null;
}

export function useBanCheck() {
  const [banStatus, setBanStatus] = useState<BanStatus>({
    isBanned: false,
    userId: null,
    username: null,
  });
  const [isChecking, setIsChecking] = useState(false);
  const [manualRefresh, setManualRefresh] = useState(0); // Trigger manual refresh

  useEffect(() => {
    let subscription: any;
    let authListener: any;

    const checkBanStatus = async () => {
      try {
        setIsChecking(true);
        // Get current user
        const {
          data: { user },
        } = await supabase.auth.getUser();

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

        if (error) {
          logger.error('Error checking ban status:', error);
          setIsChecking(false);
          return null;
        }

        // If user doesn't exist yet (brand new signup), treat as not banned
        if (!userData) {
          logger.log('User profile not found yet (new signup), treating as not banned');
          setBanStatus({ isBanned: false, userId: user.id, username: null });
          setIsChecking(false);
          return user.id;
        }

        if (userData) {
          setBanStatus({
            isBanned: userData.is_banned || false,
            userId: user.id,
            username: userData.username,
          });

          // If user is banned, show ban notification
          if (userData.is_banned) {
            logger.log('User is banned, showing ban notification');
          }
        }

        setIsChecking(false);
        return user.id;
      } catch (error) {
        logger.error('Error in ban check:', error);
        setIsChecking(false);
        return null;
      }
    };

    const setupRealtimeSubscription = async (userId: string) => {
      // Cleanup existing subscription first
      if (subscription) {
        logger.log('🔴 Cleaning up old subscription');
        await subscription.unsubscribe();
        subscription = null;
      }

      logger.log('🔴 Setting up realtime ban detection for user:', userId);

      // Subscribe to real-time changes on the user's ban status
      subscription = supabase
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
            logger.log('🔴 REALTIME: Ban status changed!', payload);
            const newData = payload.new as any;

            if (newData.is_banned) {
              logger.log('🚫 REALTIME: User was just banned!');

              // Set ban status to show modal
              // Keep user logged in so they stay on ban modal and can't create new accounts
              setBanStatus({
                isBanned: true,
                userId: userId,
                username: newData.username,
              });
            } else {
              logger.log('✅ REALTIME: User was unbanned!');
              setBanStatus({
                isBanned: false,
                userId: userId,
                username: newData.username,
              });
            }
          }
        )
        .subscribe((status) => {
          logger.log('🔴 Realtime subscription status:', status);
        });
    };

    const initialize = async () => {
      // Initial check
      const userId = await checkBanStatus();

      // Setup real-time subscription if user exists
      if (userId) {
        await setupRealtimeSubscription(userId);
      }
    };

    // Listen for auth state changes
    const { data: authListenerData } = supabase.auth.onAuthStateChange(async (event, session) => {
      logger.log('🔐 Auth state changed:', event);

      if (event === 'SIGNED_IN' && session?.user) {
        // User just signed in, set up ban check and subscription
        logger.log('🔐 User signed in, setting up ban monitoring');
        const userId = await checkBanStatus();
        if (userId) {
          await setupRealtimeSubscription(userId);
        }
      } else if (event === 'SIGNED_OUT') {
        // User signed out, cleanup
        logger.log('🔐 User signed out, cleaning up');
        setBanStatus({ isBanned: false, userId: null, username: null });
        setIsChecking(false);
        if (subscription) {
          await subscription.unsubscribe();
          subscription = null;
        }
      }
    });

    authListener = authListenerData;

    // Initialize on mount
    initialize();

    // Cleanup
    return () => {
      if (subscription) {
        subscription.unsubscribe();
      }
      if (authListener) {
        authListener.subscription.unsubscribe();
      }
    };
  }, [manualRefresh]); // Re-run when manual refresh is triggered

  // Manual refresh function for "Refresh Status" button
  const refreshBanStatus = () => {
    logger.log('🔄 Manual refresh triggered');
    setManualRefresh(prev => prev + 1);
  };

  return { banStatus, isChecking, refreshBanStatus };
}
