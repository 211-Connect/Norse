'use client';

import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { tabTotalAtom } from '../v2/need-tab-state';
import { useLoadedPages } from '../v2/use-loaded-pages';

export function ResultTotal() {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const {
    totalResults: serverTotal,
    isTotalCapped: serverCapped,
    currentPage: serverPage,
  } = useSearchResults();
  const tabTotal = useAtomValue(tabTotalAtom);
  const { pages } = useLoadedPages();
  const resultTotal = tabTotal ?? serverTotal;
  const isTotalCapped = tabTotal === null && serverCapped;
  const currentPage = tabTotal === null ? serverPage : 1;

  const limit = appConfig?.search?.resultsLimit ?? 0;

  const counterStart = Math.round(
    Math.abs(
      Math.min(Math.max(currentPage * limit - limit + 1, 0), resultTotal),
    ),
  );

  const counterEnd = Math.round(
    Math.abs(
      Math.min(Math.max((currentPage + pages.length) * limit, 0), resultTotal),
    ),
  );

  return (
    <div
      id="result-total"
      className="text-sm"
      aria-live="polite"
      aria-atomic="true"
    >
      {counterStart}-{counterEnd}
      {` `}
      {t('of')}
      {` `}
      {resultTotal.toLocaleString()}
      {isTotalCapped && '+'}
    </div>
  );
}
