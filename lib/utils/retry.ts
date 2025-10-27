import { logger } from './logger';

interface RetryOptions {
  maxRetries?: number;
  initialDelay?: number;
  maxDelay?: number;
  shouldRetry?: (error: any) => boolean;
}

/**
 * Retry utility for network requests with exponential backoff
 *
 * @param operation - The async operation to retry
 * @param options - Configuration options for retry behavior
 * @returns The result of the operation
 *
 * @example
 * const data = await withRetry(
 *   async () => {
 *     const { data, error } = await supabase.from('blips').select('*');
 *     if (error) throw error;
 *     return data;
 *   },
 *   { maxRetries: 3 }
 * );
 */
export async function withRetry<T>(
  operation: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    maxRetries = 3,
    initialDelay = 1000,
    maxDelay = 10000,
    shouldRetry = (error) => {
      // Don't retry auth errors or 400-level errors (client errors)
      if (error?.code === 'PGRST301') return false; // Auth required
      if (error?.message?.includes('JWT')) return false; // JWT errors
      if (error?.status >= 400 && error?.status < 500) return false; // Client errors

      // Retry on network errors, 500-level errors, timeouts
      return true;
    }
  } = options;

  let lastError: any;
  let attempt = 0;

  while (attempt < maxRetries) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      attempt++;

      // Check if we should retry this error
      if (!shouldRetry(error)) {
        logger.log(`❌ [Retry] Not retrying error (non-retryable):`, error);
        throw error;
      }

      // Don't retry if we've exhausted our attempts
      if (attempt >= maxRetries) {
        logger.error(`❌ [Retry] Max retries (${maxRetries}) exceeded`);
        throw error;
      }

      // Calculate delay with exponential backoff
      const delay = Math.min(initialDelay * Math.pow(2, attempt - 1), maxDelay);

      logger.log(`⚠️ [Retry] Attempt ${attempt}/${maxRetries} failed. Retrying in ${delay}ms...`);
      logger.log(`   Error:`, (error as any)?.message || error);

      // Wait before retrying
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }

  // Should never reach here, but TypeScript needs this
  throw lastError;
}

/**
 * Creates a retry-wrapped version of an async function
 *
 * @param fn - The function to wrap
 * @param options - Retry options
 * @returns A new function that automatically retries on failure
 *
 * @example
 * const fetchBlipsWithRetry = retryable(
 *   async (userId: string) => {
 *     const { data, error } = await supabase
 *       .from('blips')
 *       .select('*')
 *       .eq('user_id', userId);
 *     if (error) throw error;
 *     return data;
 *   },
 *   { maxRetries: 3 }
 * );
 *
 * // Use it
 * const blips = await fetchBlipsWithRetry('user-123');
 */
export function retryable<TArgs extends any[], TReturn>(
  fn: (...args: TArgs) => Promise<TReturn>,
  options: RetryOptions = {}
): (...args: TArgs) => Promise<TReturn> {
  return (...args: TArgs) => withRetry(() => fn(...args), options);
}
