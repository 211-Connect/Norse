import { AppConfig } from '@/types/appConfig';

import { ResultType } from '@/app/(app)/shared/store/results';

export function isPinned(
  result: Pick<ResultType, 'priority'>,
  appConfig: AppConfig,
): boolean {
  return (
    result.priority === 1 && appConfig.search.pinnedResourcesMode !== 'ignore'
  );
}
