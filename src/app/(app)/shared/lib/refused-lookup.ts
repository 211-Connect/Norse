/**
 * A lookup the server refused (docs/public-endpoint-protection.md). Thrown in
 * the browser so React Query keeps no empty answer: the next time the term is
 * typed it is asked again.
 */
export class RefusedLookupError extends Error {
  constructor() {
    super('Lookup refused');
    this.name = 'RefusedLookupError';
  }
}

export function acceptedLookup<T>(result: T | null): T {
  if (result === null) throw new RefusedLookupError();
  return result;
}

/** React Query's default three retries, but none against a limit. */
export const retryLookup = (failureCount: number, error: Error): boolean =>
  !(error instanceof RefusedLookupError) && failureCount < 3;
