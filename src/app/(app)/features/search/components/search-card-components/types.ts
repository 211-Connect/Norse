import { ResultType } from '@/app/(app)/shared/store/results';

import { SearchCardCustomAttributeConfig } from '../../types/card-layout-config';

export interface SearchCardComponentProps {
  result: ResultType;
  distance?: string;
  rank?: number;
  showsAddress?: boolean;
  customAttribute?: SearchCardCustomAttributeConfig | null;
}
