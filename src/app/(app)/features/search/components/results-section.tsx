'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import qs from 'qs';
import {
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { ArrowUp } from 'lucide-react';
import { DirectoryPrintControl } from '@/app/(app)/shared/components/directory-print/directory-print-control';
import { useDefaultDirectoryPdfDocument } from '@/app/(app)/shared/components/directory-print/use-default-directory-pdf-document';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { quickScrollTo } from '@/app/(app)/shared/lib/quick-scroll';
import { cn } from '@/app/(app)/shared/lib/utils';
import { usePrintableDirectorySearchContext } from '@/app/(app)/shared/hooks/use-printable-directory-search-context';
import { getPrintableDirectoryData } from '@/app/(app)/shared/serverActions/search/getPrintableDirectoryData';
import { Button } from '@/app/(app)/shared/components/ui/button';
import { ShareButton } from '@/app/(app)/shared/components/share-button';
import {
  Alert,
  AlertDescription,
} from '@/app/(app)/shared/components/ui/alert';
import {
  queryAtom,
  queryLabelAtom,
  queryTypeAtom,
} from '@/app/(app)/shared/store/search';

import { useEffectiveSearchParams } from '../context/fixed-search-context';
import { useSearchResults } from '../context/search-results-context';
import { usePinPageRequest } from '../hooks/usePinPageRequest';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import { PrintableDirectoryContextBanner } from './printable-directory-context-banner';
import { RenderResults } from './render-results';
import { ResultTotal } from './result-total';
import { ResultsPagination } from './results-pagination';
import { SortSelect } from './sort-select';
import { SaveQueryToDirectoryButton } from './save-query-to-directory-button';
import { useV2Failure } from './v2-failure-context';

const ResultsTabsRowV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsTabsRowV2),
);
const ResultsSortV2 = dynamic(() =>
  import('./results-sort-v2').then((m) => m.ResultsSortV2),
);

const SEARCH_RESULTS_HEADING_ID = 'search-results-heading';
const PENDING_FOCUS_TARGET_STORAGE_KEY = 'pending-search-focus-target';

export type AiAlertType = 'low_info' | 'low_confidence' | 'general';

type ResultsSectionProps = {
  cardLayout: SearchCardLayoutConfig;
  aiSearchAlert?: string;
  className?: string;
  header?: ReactNode;
  footer?: ReactNode;
};

const getAiAlertMessageKey = (aiSearchAlert?: string): string | undefined => {
  if (aiSearchAlert === 'low_info') {
    return 'ai_broadened_results_alert_low_info';
  }

  if (aiSearchAlert === 'low_confidence') {
    return 'ai_broadened_results_alert_low_confidence';
  }

  if (aiSearchAlert) {
    return 'ai_broadened_results_alert';
  }

  return undefined;
};

const toSingleString = (value: unknown): string | undefined => {
  if (typeof value === 'string') {
    return value;
  }

  if (Array.isArray(value) && typeof value[0] === 'string') {
    return value[0];
  }

  return undefined;
};

const parseDistanceParam = (value?: string): number | undefined => {
  if (!value) {
    return undefined;
  }

  const parsed = Number(value);

  if (!Number.isInteger(parsed) || parsed < 0) {
    return undefined;
  }

  return parsed;
};

export function ResultsSection({
  cardLayout,
  aiSearchAlert,
  className,
  header,
  footer,
}: ResultsSectionProps) {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const v2 = appConfig.featureFlags.enableV2Api;
  // On a landing page, the page's own search is not in the query string.
  const searchParams = useEffectiveSearchParams();
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const { results, totalResults, currentPage } = useSearchResults();
  const { failed } = useV2Failure();
  const resultsCount = results.length;
  const sectionRef = useRef<HTMLElement>(null);
  usePinPageRequest();
  const firstResultId = results[0]?._id;
  useEffect(() => {
    if (sectionRef.current) sectionRef.current.scrollTop = 0;
  }, [currentPage, firstResultId]);
  const query = useAtomValue(queryAtom);
  const queryLabel = useAtomValue(queryLabelAtom);
  const queryType = useAtomValue(queryTypeAtom);
  const shareTitle = queryLabel || query || t('no_query');
  const shareBody = t('share_body', { count: totalResults, title: shareTitle });
  const printableListName = shareTitle;
  const aiAlertMessageKey = getAiAlertMessageKey(aiSearchAlert);
  const {
    context: directoryContext,
    isLoading: isDirectoryContextLoading,
    dismiss: dismissDirectoryContext,
  } = usePrintableDirectorySearchContext();
  const serializedQueryParams = useMemo(() => {
    const parsedParams = qs.parse(searchParams?.toString() ?? '');
    const parsedDistance = parseDistanceParam(
      toSingleString(parsedParams.distance),
    );
    const parsedFilters =
      parsedParams.filters &&
      typeof parsedParams.filters === 'object' &&
      !Array.isArray(parsedParams.filters)
        ? (parsedParams.filters as Record<string, unknown>)
        : undefined;

    // The search's label is saved as the source's title, not as a param.
    // The save dialog sanitizes these (`toQuerySourceParams()`).
    const nextParams: Record<string, unknown> = {
      query: toSingleString(parsedParams.query) || query,
      query_type: toSingleString(parsedParams.query_type) || queryType,
      organization_id: toSingleString(parsedParams.organization_id),
      coords: toSingleString(parsedParams.coords),
      location: toSingleString(parsedParams.location),
      region: toSingleString(parsedParams.region),
    };

    if (parsedDistance !== undefined && !nextParams.region) {
      nextParams.distance = parsedDistance;
    }

    if (parsedFilters) {
      nextParams.filters = parsedFilters;
    }

    return nextParams;
  }, [searchParams, query, queryType]);

  const showSort = queryType !== 'hybrid';

  const [firstResultOutOfView, setFirstResultOutOfView] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!v2 || !section) return;

    const update = () => {
      const first = section.querySelector('[data-testid="result-rank"]');
      setFirstResultOutOfView(
        first ? first.getBoundingClientRect().bottom <= 0 : false,
      );
    };

    update();
    window.addEventListener('scroll', update, { passive: true });
    section.addEventListener('scroll', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      section.removeEventListener('scroll', update);
    };
  }, [v2, results]);

  const jumpToTop = useCallback(() => {
    const section = sectionRef.current;
    if (section && section.scrollHeight > section.clientHeight) {
      quickScrollTo(section, 0);
    } else {
      quickScrollTo(window, 0);
    }
    resultsHeadingRef.current?.focus({ preventScroll: true });
  }, []);

  const loadPrintableData = useCallback(
    (locale: string) => {
      const ids = results
        .map((result) => result.id || result._id)
        .filter(Boolean);

      return getPrintableDirectoryData(
        ids,
        locale,
        appConfig.tenantId,
        printableListName,
      );
    },
    [results, appConfig.tenantId, printableListName],
  );
  const renderPdfDocument = useDefaultDirectoryPdfDocument();

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const pendingTarget = window.sessionStorage.getItem(
      PENDING_FOCUS_TARGET_STORAGE_KEY,
    );

    if (pendingTarget !== SEARCH_RESULTS_HEADING_ID) return;

    window.sessionStorage.removeItem(PENDING_FOCUS_TARGET_STORAGE_KEY);
    resultsHeadingRef.current?.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }, [currentPage, resultsCount, totalResults]);

  return (
    <section
      ref={sectionRef}
      id="search-container"
      aria-labelledby={SEARCH_RESULTS_HEADING_ID}
      className={cn(
        'bg-muted/40 relative flex w-full flex-col gap-3 overflow-y-auto p-2.5 lg:max-w-100 xl:max-w-137.5 print:bg-transparent',
        v2 && 'lg:scroll-visible lg:h-full lg:min-h-0 lg:overscroll-contain',
        className,
      )}
    >
      <h2
        id={SEARCH_RESULTS_HEADING_ID}
        ref={resultsHeadingRef}
        className="sr-only"
        tabIndex={-1}
      >
        Search Results
      </h2>
      {header}
      <div className="flex flex-col gap-3 print:hidden">
        {directoryContext && (
          <PrintableDirectoryContextBanner
            context={directoryContext}
            onDismiss={dismissDirectoryContext}
          />
        )}
        {aiAlertMessageKey && (
          <Alert>
            <AlertDescription>{t(aiAlertMessageKey)}</AlertDescription>
          </Alert>
        )}
        {!failed && (
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-3">
            {v2 ? <ResultsPagination compact /> : <ResultTotal />}
            <div
              className={cn(
                v2
                  ? 'flex items-center gap-4 md:contents'
                  : 'flex flex-wrap justify-end gap-2.5',
              )}
            >
              <div
                className={cn(
                  'flex items-center gap-2',
                  v2 ? 'md:ml-auto md:gap-2.5' : 'contents',
                )}
              >
                {v2 && <ResultsSortV2 />}
                {resultsCount > 0 && (
                  <DirectoryPrintControl
                    variant={v2 ? 'icon-below-md' : undefined}
                    loadData={loadPrintableData}
                    renderDocument={renderPdfDocument}
                  />
                )}
                {/* When editing a source, allow saving a query that matches
                  nothing yet — the user may be narrowing it on purpose. */}
                {(resultsCount > 0 || directoryContext?.source) && (
                  <SaveQueryToDirectoryButton
                    queryTitle={shareTitle}
                    queryParams={serializedQueryParams}
                    directoryContext={directoryContext}
                    disabled={isDirectoryContextLoading}
                  />
                )}
                <ShareButton
                  title={shareTitle}
                  body={shareBody}
                  variant={v2 ? 'icon-below-md' : undefined}
                />
              </div>
            </div>
            {v2 && <ResultsTabsRowV2 />}
          </div>
        )}
        {!v2 && showSort && <SortSelect />}
      </div>

      <div className="flex flex-col gap-6">
        <RenderResults cardLayout={cardLayout} />
        {!failed && <ResultsPagination />}
      </div>
      {v2 && !failed && resultsCount > 0 && firstResultOutOfView && (
        <Button
          type="button"
          className="fixed right-4 bottom-[calc(max(1rem,env(safe-area-inset-bottom))+4.5rem)] z-30 shadow-md hover:shadow-md md:bottom-4 lg:sticky lg:right-auto lg:bottom-3 lg:self-center print:hidden"
          onClick={jumpToTop}
          data-testid="jump-to-top"
        >
          <ArrowUp className="size-4" aria-hidden="true" />
          {t('jump_to_top', 'Jump to top')}
        </Button>
      )}
      {footer}
    </section>
  );
}
