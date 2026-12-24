'use client';

import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';
import { cn } from '@/app/(app)/shared/lib/utils';

import { useLoadedPages } from '../v2/use-loaded-pages';
import { EndOfBest } from './end-of-best';

export const LOAD_MORE_ID = 'load-more';
const NEAR_END_PX = 600;

export function LoadMoreResults() {
  const { t } = useTranslation('page-search');
  const { hasMore, loading, failed, loadMore } = useLoadedPages();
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

  if (!hasMore) return <EndOfBest hasMore={hasMore} />;
  return (
    <div
      id={LOAD_MORE_ID}
      ref={endRef}
      className={cn(
        'flex flex-col items-center gap-2 py-2',
        !failed && 'print:hidden',
      )}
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
        className="print:hidden"
        disabled={loading}
        aria-busy={loading}
        onClick={loadMore}
      >
        {loading ? t('loading_more', 'Loading…') : t('load_more', 'Load more')}
      </Button>
    </div>
  );
}
