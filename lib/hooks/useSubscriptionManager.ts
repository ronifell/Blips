import { useEffect, useRef } from 'react';
import { RealtimeChannel } from '@supabase/supabase-js';
import { logger } from '../utils/logger';

/**
 * Subscription Manager Hook
 *
 * Prevents memory leaks by tracking and cleaning up all Supabase subscriptions
 * Uses a ref-based approach to ensure cleanup happens even if component unmounts mid-subscription
 */

export function useSubscriptionManager() {
  const subscriptionsRef = useRef<Set<RealtimeChannel>>(new Set());
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    return () => {
      isMountedRef.current = false;
      cleanup();
    };
  }, []);

  const addSubscription = (channel: RealtimeChannel, debugName?: string) => {
    subscriptionsRef.current.add(channel);
    logger.log(`📡 [SubManager] Added subscription: ${debugName || 'unnamed'} (total: ${subscriptionsRef.current.size})`);
  };

  const removeSubscription = async (channel: RealtimeChannel, debugName?: string) => {
    try {
      await channel.unsubscribe();
      subscriptionsRef.current.delete(channel);
      logger.log(`📡 [SubManager] Removed subscription: ${debugName || 'unnamed'} (remaining: ${subscriptionsRef.current.size})`);
    } catch (error) {
      logger.error(`❌ [SubManager] Error removing subscription ${debugName}:`, error);
    }
  };

  const cleanup = async () => {
    const count = subscriptionsRef.current.size;
    if (count === 0) return;

    logger.log(`📡 [SubManager] Cleaning up ${count} subscriptions...`);

    const unsubPromises = Array.from(subscriptionsRef.current).map(async (channel) => {
      try {
        await channel.unsubscribe();
      } catch (error) {
        logger.error('❌ [SubManager] Error during cleanup:', error);
      }
    });

    await Promise.allSettled(unsubPromises);
    subscriptionsRef.current.clear();

    logger.log(`✅ [SubManager] Cleanup complete`);
  };

  return {
    addSubscription,
    removeSubscription,
    cleanup,
    isMounted: () => isMountedRef.current,
    subscriptionCount: () => subscriptionsRef.current.size,
  };
}

/**
 * Example usage in a component:
 *
 * function MyComponent() {
 *   const subManager = useSubscriptionManager();
 *
 *   useEffect(() => {
 *     const channel = supabase
 *       .channel('my-channel')
 *       .on('postgres_changes', {...}, callback)
 *       .subscribe();
 *
 *     subManager.addSubscription(channel, 'my-channel');
 *
 *     // Cleanup happens automatically via useEffect cleanup
 *   }, []);
 * }
 */
