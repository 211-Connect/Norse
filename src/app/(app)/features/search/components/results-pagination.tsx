'use client';

import { useAtomValue } from 'jotai';

import { CustomPagination } from '@/app/(app)/shared/components/custom-pagination';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { useMarkRefinement } from '../hooks/useNavFrom';
import { useIsV2 } from './v2-results-bridge';
import { tabTotalAtom } from '../v2/need-tab-state';
import { ResultTotal } from './result-total';
import { SEARCH_RESULTS_HEADING_ID } from './filter/constants';

export function ResultsPagination({ compact }: { compact?: boolean }) {
  const appConfig = useAppConfig();
  const { totalResults, currentPage } = useSearchResults();
  const markRefinement = useMarkRefinement();

  const limit = appConfig?.search?.resultsLimit ?? 1;
  const totalPages = Math.ceil(totalResults / limit);

  const tabTotal = useAtomValue(tabTotalAtom);
  const isV2 = useIsV2();

  if (isV2) {
    return compact ? <ResultTotal /> : null;
  }

  if (tabTotal !== null) {
    return compact ? <ResultTotal /> : null;
  }

  if (totalPages <= 1) {
    return compact ? <ResultTotal /> : null;
  }

  return (
    <div className="print:hidden">
      <CustomPagination
        total={totalPages}
        totalResults={totalResults}
        activePage={currentPage}
        siblings={1}
        boundaries={1}
        focusTargetId={SEARCH_RESULTS_HEADING_ID}
        compact={compact}
        showFirstPage={appConfig.featureFlags.enableV2Api}
        onNavigate={(link) => markRefinement('next_page', link)}
        stepperLabel={compact ? <ResultTotal /> : undefined}
      />
    </div>
  );
}
