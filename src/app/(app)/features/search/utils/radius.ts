import { withoutCrawlTrapKeys } from '@/lib/crawl-trap';

export function showsRadiusSelect({
  radiusValues,
  hasCoordinates,
  region,
}: {
  radiusValues: { value?: number | null }[] | undefined;
  hasCoordinates: boolean;
  region: string | null | undefined;
}): boolean {
  const configured = (radiusValues ?? []).some(
    (option) => typeof option.value === 'number',
  );
  return configured && hasCoordinates && !region;
}

export function radiusHref(
  pathname: string | null,
  searchParams: URLSearchParams | null | undefined,
  distance: string,
): string {
  const params = withoutCrawlTrapKeys(
    new URLSearchParams(searchParams?.toString()),
  );
  params.set('distance', distance);
  params.delete('page');
  return `${pathname ?? ''}?${params.toString()}`;
}

export function showsRadiusInFilterPanel({
  hasCoordinates,
  besideSort,
}: {
  hasCoordinates: boolean;
  besideSort: boolean;
}): boolean {
  return hasCoordinates && !besideSort;
}
