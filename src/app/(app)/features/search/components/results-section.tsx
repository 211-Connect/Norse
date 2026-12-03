'use client';

import { useAtomValue } from 'jotai';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import qs from 'qs';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DirectoryPrintControl } from '@/app/(app)/shared/components/directory-print/directory-print-control';
import { useDefaultDirectoryPdfDocument } from '@/app/(app)/shared/components/directory-print/use-default-directory-pdf-document';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { HEADER_ID } from '@/app/(app)/shared/lib/constants';
import { cn } from '@/app/(app)/shared/lib/utils';
import { usePrintableDirectorySearchContext } from '@/app/(app)/shared/hooks/use-printable-directory-search-context';
import { getPrintableDirectoryData } from '@/app/(app)/shared/serverActions/search/getPrintableDirectoryData';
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

import { useSearchResults } from '../context/search-results-context';
import { SearchCardLayoutConfig } from '../types/card-layout-config';
import { PrintableDirectoryContextBanner } from './printable-directory-context-banner';
import { RenderResults } from './render-results';
import { ResultTotal } from './result-total';
import { ResultsPagination } from './results-pagination';
import { SortSelect } from './sort-select';
import { SaveQueryToDirectoryButton } from './save-query-to-directory-button';
import { useV2Failure } from './v2-failure-context';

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

function useStickyHeaderOffset() {
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const header = document.getElementById(HEADER_ID);
    if (!header) return;
    const measure = () => setOffset(header.getBoundingClientRect().height);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);
  return offset;
}

export function ResultsSection({
  cardLayout,
  aiSearchAlert,
  className,
}: ResultsSectionProps) {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const v2 = appConfig.featureFlags.enableV2Api;
  const searchParams = useSearchParams();
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const { results, totalResults, currentPage } = useSearchResults();
  const { failed } = useV2Failure();
  const resultsCount = results.length;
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

  const stickyTop = useStickyHeaderOffset();

  return (
    <section
      id="search-container"
      aria-labelledby={SEARCH_RESULTS_HEADING_ID}
      className={cn(
        'bg-muted/40 flex w-full flex-col gap-3 overflow-y-auto p-2.5 lg:max-w-100 xl:max-w-137.5 print:bg-transparent',
        v2 && 'overflow-y-visible max-md:pb-24',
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
      <div
        className={
          v2
            ? 'bg-muted sticky z-10 -mx-2.5 -mt-2.5 flex flex-col gap-3 px-2.5 pt-2.5 pb-2 print:hidden'
            : 'flex flex-col gap-3 print:hidden'
        }
        data-testid="results-header"
        style={
          v2 ? { top: `var(--results-sticky-top, ${stickyTop}px)` } : undefined
        }
      >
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
          <div className="flex items-center justify-between">
            <ResultTotal />
            <div className="flex flex-wrap justify-end gap-2.5">
              {resultsCount > 0 && (
                <DirectoryPrintControl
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
              <ShareButton title={shareTitle} body={shareBody} />
            </div>
          </div>
        )}
        {v2 ? <ResultsSortV2 /> : showSort && <SortSelect />}
      </div>

      <div className="flex flex-col gap-6">
        <RenderResults cardLayout={cardLayout} />
        {!failed && <ResultsPagination />}
      </div>
    </section>
  );
}
