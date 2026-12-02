import { ResultType } from '@/app/(app)/shared/store/results';

import { SearchCardCustomAttributeConfig } from '../../types/card-layout-config';

export type MatchedNeed = { code: string; label: string };

export interface SearchCardComponentProps {
  result: ResultType;
  customAttribute?: SearchCardCustomAttributeConfig | null;
  matchedNeeds?: MatchedNeed[];
}
