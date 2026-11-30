import type { V2Response } from './v2-contract';

/**
 * A server render with a seed shows the seed, whatever the process-wide query cache holds for the
 * key: an older entry without data ignores `initialData`, so its flags (fetching, pending, error)
 * would describe that entry and the HTML would differ from the browser's first render (hydration
 * mismatch on `disabled`). Browser and no-seed renders get the result unchanged.
 */
export function seededResult<
  R extends {
    data: V2Response | undefined;
    isFetching: boolean;
    isPending: boolean;
    isLoading: boolean;
    isPlaceholderData: boolean;
    isError: boolean;
    isSuccess: boolean;
    failureCount: number;
    status: string;
    fetchStatus: string;
  },
>(result: R, seed: { data: V2Response } | null | undefined, isServer: boolean) {
  if (!isServer || !seed) return result;
  return {
    ...result,
    data: seed.data,
    isFetching: false,
    isPending: false,
    isLoading: false,
    isPlaceholderData: false,
    isError: false,
    isSuccess: true,
    failureCount: 0,
    status: 'success',
    fetchStatus: 'idle',
  } as R;
}
