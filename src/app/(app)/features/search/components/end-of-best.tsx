'use client';

import { useAtomValue } from 'jotai';
import { useTranslation } from 'react-i18next';

import { Button } from '@/app/(app)/shared/components/ui/button';

import { needTabsAtom } from '../v2/need-tab-state';
import { isEndOfBest } from '../v2/result-lists';
import { useResultLists, useSelectList } from '../v2/use-result-lists';
import { useResultRange } from './result-total';

export function EndOfBest({ hasMore }: { hasMore: boolean }) {
  const { t } = useTranslation('page-search');
  const lists = useResultLists();
  const selectList = useSelectList(lists?.open ?? null);
  const { active } = useAtomValue(needTabsAtom);
  const { total } = useResultRange();
  const ends = isEndOfBest({
    open: lists?.open ?? null,
    tab: active,
    hasMore,
    stale: lists?.stale ?? false,
  });
  if (!ends || !lists?.cut || !lists.counts.best) return null;
  const { best, all } = lists.counts;
  return (
    <div
      className="flex flex-col items-center gap-2 py-2 print:hidden"
      data-testid="end-of-best"
    >
      {total > 0 && (
        <p className="text-sm">
          {t('end_of_best', {
            formatted: best,
            defaultValue: 'End of Best: {{formatted}} services.',
          })}
        </p>
      )}
      <Button type="button" variant="outline" onClick={() => selectList('all')}>
        {all
          ? t('show_all_count', {
              formatted: all,
              defaultValue: 'Show all {{formatted}}',
            })
          : t('need_tabs_all', { defaultValue: 'All results' })}
      </Button>
    </div>
  );
}
