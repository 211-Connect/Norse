import type { SortOption } from '@/app/(app)/shared/utils/getSortOption';

export const showsSort = ({
  queryType,
  isV2,
}: {
  queryType: string | undefined;
  isV2: boolean;
}): boolean => isV2 || queryType !== 'hybrid';

type SortedHit = { sort?: (number | string)[] | null };

const sortedByName = (hits: readonly SortedHit[]): boolean =>
  hits.some((hit) =>
    hit.sort?.slice(0, -1).some((value) => typeof value === 'string'),
  );

export const serverSortInsteadOfRelevance = (
  call: Pick<URLSearchParams, 'get' | 'has'>,
  hits: readonly SortedHit[] = [],
): SortOption | null => {
  const asked = call.get('sort') ?? 'relevance';
  if (asked === 'relevance' && sortedByName(hits)) return 'organization';
  if (call.has('query') || call.has('needs')) return null;
  const fromPoint = call.has('taxonomy') || !call.has('region');
  return call.has('coords') && fromPoint ? 'distance' : 'organization';
};

export const shownSort = (
  sort: SortOption,
  textless: SortOption | null,
): SortOption => (sort === 'relevance' && textless ? textless : sort);

export const sortOptionValues = ({
  isV2,
  textless = null,
  showServiceName,
  hasCoordinates,
}: {
  isV2: boolean;
  showServiceName: boolean;
  hasCoordinates: boolean;
  textless?: SortOption | null;
}): SortOption[] => {
  const relevance: SortOption[] = textless ? [] : ['relevance'];
  const distance: SortOption[] = hasCoordinates ? ['distance'] : [];
  const v2ServiceName: SortOption[] = showServiceName ? ['name'] : [];
  const v1ProviderName: SortOption[] = showServiceName ? ['organization'] : [];
  return isV2
    ? [...relevance, ...distance, 'organization', ...v2ServiceName]
    : [...relevance, 'name', ...v1ProviderName, ...distance];
};

const V1_SORT_LABEL: Record<SortOption, string> = {
  relevance: 'Most Relevant',
  name: 'Resource Name',
  organization: 'Provider Name',
  distance: 'Nearest First',
};

export const V2_SORT_LABEL = {
  relevance: 'Most Relevant',
  distance: 'Nearest First',
  name: 'Alphabetical by service name',
  organization: 'Alphabetical by provider name',
} as const;

export function sortLabel(value: SortOption, isV2: boolean): string {
  return isV2 ? V2_SORT_LABEL[value] : V1_SORT_LABEL[value];
}
