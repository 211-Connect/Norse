'use client';

import { CustomPagination } from '@/app/(app)/shared/components/custom-pagination';
import { Skeleton } from '@/app/(app)/shared/components/ui/skeleton';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { useMarkRefinement } from '../hooks/useNavFrom';
import { ResultTotal } from './result-total';
import { useV2ResultsPending } from './use-v2-results-pending';

export function ResultsPagination({ compact }: { compact?: boolean }) {
  const appConfig = useAppConfig();
  const { totalResults, currentPage } = useSearchResults();
  const markRefinement = useMarkRefinement();
  const pending = useV2ResultsPending();

  const limit = appConfig?.search?.resultsLimit ?? 1;
  const totalPages = Math.ceil(totalResults / limit);

  if (compact && pending) {
    return (
      <Skeleton
        aria-hidden="true"
        className="h-4 w-24"
        data-testid="result-total-loading"
      />
    );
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
        focusTargetId="search-results-heading"
        compact={compact}
        showFirstPage={appConfig.featureFlags.enableV2Api}
        onNavigate={(link) => markRefinement('next_page', link)}
        stepperLabel={compact ? <ResultTotal /> : undefined}
      />
    </div>
  );
}
