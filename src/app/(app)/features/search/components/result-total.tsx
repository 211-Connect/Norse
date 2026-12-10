'use client';

import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';

import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';

import { useSearchResults } from '../context/search-results-context';
import { activeTabCountAtom } from '../v2/need-tab-state';

export function ResultTotal() {
  const { t } = useTranslation('page-search');
  const appConfig = useAppConfig();
  const {
    totalResults: searchTotal,
    isTotalCapped: searchCapped,
    currentPage: searchPage,
  } = useSearchResults();
  const tabCount = useAtomValue(activeTabCountAtom);
  const inTab = tabCount !== null;
  const resultTotal = inTab ? tabCount : searchTotal;
  const isTotalCapped = inTab ? false : searchCapped;
  const currentPage = inTab ? 1 : searchPage;

  const limit = inTab ? resultTotal : (appConfig?.search?.resultsLimit ?? 0);

  const counterStart = Math.round(
    Math.abs(
      Math.min(Math.max(currentPage * limit - limit + 1, 0), resultTotal),
    ),
  );

  const counterEnd = Math.round(
    Math.abs(Math.min(Math.max(currentPage * limit, 0), resultTotal)),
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
