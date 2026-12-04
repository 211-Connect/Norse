import type { SortOption } from '@/app/(app)/shared/utils/getSortOption';

export const showsSort = ({
  queryType,
  isV2,
}: {
  queryType: string | undefined;
  isV2: boolean;
}): boolean => isV2 || queryType !== 'hybrid';

export const sortOptionValues = ({
  isV2,
  showServiceName,
  hasCoordinates,
}: {
  isV2: boolean;
  showServiceName: boolean;
  hasCoordinates: boolean;
}): SortOption[] => {
  const relevance: SortOption[] = ['relevance'];
  const distance: SortOption[] = hasCoordinates ? ['distance'] : [];
  const organization: SortOption[] = showServiceName ? ['organization'] : [];
  return isV2
    ? [...relevance, ...distance, ...organization, 'name']
    : [...relevance, 'name', ...organization, ...distance];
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
  name: 'Alphabetical by provider name',
  organization: 'Alphabetical by organization',
} as const;

export function sortLabel(value: SortOption, isV2: boolean): string {
  return isV2 ? V2_SORT_LABEL[value] : V1_SORT_LABEL[value];
}
