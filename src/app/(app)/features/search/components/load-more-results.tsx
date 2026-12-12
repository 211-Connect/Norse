'use client';

import { useAtomValue } from 'jotai';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import { needTabsAtom } from '../v2/need-tab-state';
import { useLoadedPages } from '../v2/use-loaded-pages';

const NEAR_END_PX = 600;

export function LoadMoreResults() {
  const { t } = useTranslation('page-search');
  const pages = useLoadedPages();
  const { loading, failed, loadMore } = pages;
  const tabHoldsOwnHits = useAtomValue(needTabsAtom).holdsOwnHits === true;
  const hasMore = pages.hasMore && !tabHoldsOwnHits;
  const endRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef(loadMore);
  loadRef.current = loadMore;

  useEffect(() => {
    const end = endRef.current;
    if (!end || !hasMore || loading || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadRef.current();
      },
      { rootMargin: `0px 0px ${NEAR_END_PX}px 0px` },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, loading, failed]);

  if (!hasMore) return null;
  return (
    <div
      ref={endRef}
      className="flex flex-col items-center gap-2 py-2 print:hidden"
      data-testid="load-more"
    >
      {failed && (
        <p role="status" className="text-sm">
          {t('load_more_failed', 'More results did not load.')}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={loading}
        aria-busy={loading}
        onClick={loadMore}
      >
        {loading ? t('loading_more', 'Loading…') : t('load_more', 'Load more')}
      </Button>
    </div>
  );
}
