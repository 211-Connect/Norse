import type { CrawlerTrafficCountsDto } from '../../../lib/api/generated/data-contracts';

export type CrawlerSortKey = 'label' | keyof CrawlerTrafficCountsDto;

export interface CrawlerSort {
  key: CrawlerSortKey;
  descending: boolean;
}

export const DEFAULT_CRAWLER_SORT: CrawlerSort = {
  key: 'total',
  descending: true,
};

/** The same column reverses; a new one starts highest first, or from A. */
export function nextCrawlerSort(
  prev: CrawlerSort,
  key: CrawlerSortKey,
): CrawlerSort {
  return {
    key,
    descending: prev.key === key ? !prev.descending : key !== 'label',
  };
}

/** Ties go to the higher total, then to the name, in either direction. */
export function sortCrawlerRows<
  Row extends { label: string; counts: CrawlerTrafficCountsDto },
>(rows: Row[], { key, descending }: CrawlerSort): Row[] {
  const direction = descending ? -1 : 1;
  return [...rows].sort((a, b) => {
    const order =
      key === 'label'
        ? a.label.localeCompare(b.label)
        : (a.counts[key] ?? 0) - (b.counts[key] ?? 0);
    return (
      order * direction ||
      b.counts.total - a.counts.total ||
      a.label.localeCompare(b.label)
    );
  });
}
