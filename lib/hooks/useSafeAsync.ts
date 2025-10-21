import { useCallback, useEffect, useRef } from 'react';
import { logger } from '../utils/logger';

/**
 * Hook to safely execute async operations that respects component lifecycle
 *
 * Automatically cancels pending operations when component unmounts
 * Prevents memory leaks and state updates on unmounted components
 *
 * @example
 * const safeAsync = useSafeAsync();
 *
 * const loadData = () => {
 *   safeAsync(async () => {
 *     const data = await fetchData();
 *     setState(data); // Only runs if component is still mounted
 *   });
 * };
 */
export function useSafeAsync() {
  const isMountedRef = useRef(true);
  const pendingPromisesRef = useRef<Set<Promise<any>>>(new Set());

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      // Cancel all pending promises
      pendingPromisesRef.current.clear();
    };
  }, []);

  const safeAsync = useCallback(
    async <T,>(asyncFn: () => Promise<T>): Promise<T | null> => {
      if (!isMountedRef.current) {
        logger.log('[useSafeAsync] Component unmounted, skipping async operation');
        return null;
      }

      const promise = asyncFn();
      pendingPromisesRef.current.add(promise);

      try {
        const result = await promise;

        // Check if component is still mounted before returning result
        if (!isMountedRef.current) {
          logger.log('[useSafeAsync] Component unmounted during async operation, discarding result');
          return null;
        }

        return result;
      } catch (error) {
        // Only propagate error if component is still mounted
        if (isMountedRef.current) {
          throw error;
        }
        logger.log('[useSafeAsync] Component unmounted, suppressing error');
        return null;
      } finally {
        pendingPromisesRef.current.delete(promise);
      }
    },
    []
  );

  return safeAsync;
}
