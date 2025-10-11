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
  const [isChecking, setIsChecking] = useState(true);

  useEffect(() => {
    let subscription: any;

    const checkBanStatus = async () => {
      try {
        // Get current user
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          setBanStatus({ isBanned: false, userId: null, username: null });
          setIsChecking(false);
          return;
        }

        // Check if user is banned
        const { data: userData, error } = await supabase
          .from('users')
          .select('is_banned, username')
          .eq('id', user.id)
          .single();

        if (error) {
          logger.error('Error checking ban status:', error);
          setIsChecking(false);
          return;
        }

        if (userData) {
          setBanStatus({
            isBanned: userData.is_banned || false,
            userId: user.id,
            username: userData.username,
          });

          // If user is banned, sign them out immediately
          if (userData.is_banned) {
            logger.log('User is banned, showing ban notification');
          }
        }

        setIsChecking(false);
      } catch (error) {
        logger.error('Error in ban check:', error);
        setIsChecking(false);
      }
    };

    const setupRealtimeSubscription = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        logger.warn('No user found for realtime subscription');
        return;
      }

      logger.log('🔴 Setting up realtime ban detection for user:', user.id);

      // Subscribe to real-time changes on the user's ban status
      subscription = supabase
        .channel('user_ban_changes')
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'users',
            filter: `id=eq.${user.id}`,
          },
          (payload) => {
            logger.log('🔴 REALTIME: Ban status changed!', payload);
            const newData = payload.new as any;

            if (newData.is_banned) {
              logger.log('🚫 REALTIME: User was just banned!');
              setBanStatus({
                isBanned: true,
                userId: user.id,
                username: newData.username,
              });
            } else {
              logger.log('✅ REALTIME: User was unbanned!');
              setBanStatus({
                isBanned: false,
                userId: user.id,
                username: newData.username,
              });
            }
          }
        )
        .subscribe((status) => {
          logger.log('🔴 Realtime subscription status:', status);
        });
    };

    // Initial check
    checkBanStatus();

    // Setup real-time subscription
    setupRealtimeSubscription();

    // Cleanup
    return () => {
      if (subscription) {
        subscription.unsubscribe();
      }
    };
  }, []);

  return { banStatus, isChecking };
}
