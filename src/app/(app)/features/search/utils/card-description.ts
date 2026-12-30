import { ResultType } from '@/app/(app)/shared/store/results';

export function cardDescription(
  result: Partial<Pick<ResultType, 'summary' | 'description'>> | undefined,
) {
  return result?.summary || result?.description;
}
