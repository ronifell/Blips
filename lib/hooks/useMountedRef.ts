import { useEffect, useRef } from 'react';

/**
 * Hook to track if component is mounted
 *
 * Prevents memory leaks and "Can't perform a React state update on an unmounted component" warnings
 *
 * @example
 * const isMounted = useMountedRef();
 *
 * const fetchData = async () => {
 *   const data = await api.getData();
 *   if (isMounted.current) {
 *     setState(data);
 *   }
 * };
 */
export function useMountedRef() {
  const isMountedRef = useRef(true);

  useEffect(() => {
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  return isMountedRef;
}
