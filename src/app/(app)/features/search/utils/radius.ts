import { withoutCrawlTrapKeys } from '@/lib/crawl-trap';
import { areaDistance } from '@/types/areaSearch';

import type { V2Changes } from '../v2/v2-contract';

export function keepOneArea(outgoing: URLSearchParams): void {
  if (!outgoing.get('region')) return;
  const miles = areaDistance(outgoing.get('distance'));
  if (miles) outgoing.set('distance', String(miles));
  else outgoing.delete('distance');
}

export function areaHref(
  pathname: string | null,
  searchParams: URLSearchParams | null | undefined,
  changes: V2Changes,
): string {
  const params = withoutCrawlTrapKeys(
    new URLSearchParams(searchParams?.toString()),
  );
  for (const [key, value] of Object.entries(changes)) {
    if (value === null) params.delete(key);
    else params.set(key, String(value));
  }
  params.delete('page');
  return `${pathname ?? ''}?${params.toString()}`;
}
