export function enterAction({
  waitForOptions,
  loading,
}: {
  waitForOptions: boolean;
  loading: boolean;
}): 'commit' | 'wait' {
  return waitForOptions && loading ? 'wait' : 'commit';
}
