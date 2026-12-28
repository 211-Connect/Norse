/**
 * For endpoints whose answers are cached and whose upstream call costs
 * money: the limit is counted only when the call is really made, so people
 * typing common places or terms never meet it. Pure.
 */

/** Runs just before an upstream call; throws to stop it. */
export type BeforeFetch = () => Promise<void>;

class UncachedLimitError extends Error {}

/**
 * Runs `lookup` with a `beforeFetch` that stops it once `withinLimit` says
 * no; `fallback` is then returned, and nothing is cached.
 */
export async function withUncachedLimit<T>(
  withinLimit: () => Promise<boolean>,
  lookup: (beforeFetch: BeforeFetch) => Promise<T>,
  fallback: T,
): Promise<T> {
  try {
    return await lookup(async () => {
      if (!(await withinLimit())) throw new UncachedLimitError();
    });
  } catch (error) {
    if (error instanceof UncachedLimitError) return fallback;
    throw error;
  }
}

/**
 * For the server's own lookups, which have no limit: `withCache` shares one
 * fetch between concurrent callers, so one may join a browser's lookup that
 * its limit then stops. It tries again with a fetch of its own.
 */
export async function retryIfLimited<T>(lookup: () => Promise<T>): Promise<T> {
  try {
    return await lookup();
  } catch (error) {
    if (error instanceof UncachedLimitError) return lookup();
    throw error;
  }
}
