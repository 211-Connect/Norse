'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import { useLoadedPages } from '../v2/use-loaded-pages';

const NEAR_END_PX = 600;
const AUTO_LOAD_QUERY = '(min-width: 1024px)';

function subscribeToAutoLoad(onChange: () => void) {
  const query = window.matchMedia(AUTO_LOAD_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function readAutoLoad() {
  return window.matchMedia(AUTO_LOAD_QUERY).matches;
}

function useAutoLoad() {
  return useSyncExternalStore(subscribeToAutoLoad, readAutoLoad, () => false);
}

export function LoadMoreResults() {
  const { t } = useTranslation('page-search');
  const { hasMore, loading, failed, loadMore } = useLoadedPages();
  const autoLoad = useAutoLoad();
  const endRef = useRef<HTMLDivElement>(null);
  const loadRef = useRef(loadMore);
  loadRef.current = loadMore;

  useEffect(() => {
    const end = endRef.current;
    if (!end || !autoLoad || !hasMore || loading || failed) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadRef.current();
      },
      { rootMargin: `0px 0px ${NEAR_END_PX}px 0px` },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [autoLoad, hasMore, loading, failed]);

  if (!hasMore) return null;
  return (
    <div
      ref={endRef}
      className="flex flex-col items-center gap-2 pt-2 pb-24 lg:pb-2 print:hidden"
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
        className={failed ? undefined : 'lg:hidden'}
        disabled={loading}
        aria-busy={loading}
        onClick={loadMore}
      >
        {loading ? t('loading_more', 'Loading…') : t('load_more', 'Load more')}
      </Button>
    </div>
  );
}
