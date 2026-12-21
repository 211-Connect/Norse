import { LRUCache } from 'lru-cache';

/**
 * Runs lookups a page can do without: null when one fails or takes longer
 * than `budgetMs`. The failure is remembered for `retryAfterMs`, so a slow or
 * broken upstream is not asked again on every request. A late answer is not
 * cancelled: it can still fill the lookup's own cache.
 */
export function createBudget({
  budgetMs,
  retryAfterMs,
  onFailure,
}: {
  budgetMs: number;
  retryAfterMs: number;
  onFailure?: (key: string, error: unknown) => void;
}) {
  const failed = new LRUCache<string, true>({ max: 2_000, ttl: retryAfterMs });

  return async function withinBudget<T>(
    key: string,
    lookup: () => Promise<T>,
  ): Promise<T | null> {
    if (failed.has(key)) return null;
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        lookup(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error(`No answer in ${budgetMs} ms`)),
            budgetMs,
          );
        }),
      ]);
    } catch (error) {
      failed.set(key, true);
      onFailure?.(key, error);
      return null;
    } finally {
      clearTimeout(timer);
    }
  };
}
