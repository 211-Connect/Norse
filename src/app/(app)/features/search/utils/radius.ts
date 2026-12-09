import { withoutCrawlTrapKeys } from '@/lib/crawl-trap';
import { searchDistance } from '@/types/areaSearch';

import type { V2Changes } from '../v2/v2-contract';

export function keepOneArea(outgoing: URLSearchParams): void {
  const isArea = Boolean(outgoing.get('region'));
  const miles = searchDistance(outgoing.get('distance'), isArea);
  if (miles) outgoing.set('distance', String(miles));
  else if (isArea || !outgoing.has('distance')) outgoing.delete('distance');
  else outgoing.set('distance', '0');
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
