import type { V2Response } from './v2-contract';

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
