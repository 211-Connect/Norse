import { createLogger } from '@/lib/logger';

const log = createLogger('latestRequest');

export type RequestHandlers<T> = {
  done: (value: T) => void;
  failed: () => void;
};

export function createLatestRequest() {
  let latest = 0;
  const cancel = () => {
    latest += 1;
  };
  const run = async <T>(
    action: (isCurrent: () => boolean) => Promise<T>,
    { done, failed }: RequestHandlers<T>,
  ): Promise<void> => {
    cancel();
    const request = latest;
    const isCurrent = () => request === latest;
    let value: T;
    try {
      value = await action(isCurrent);
    } catch (error) {
      log.error({ err: error }, 'Dialog action failed');
      if (isCurrent()) failed();
      return;
    }
    if (isCurrent()) done(value);
  };
  return { run, cancel };
}
