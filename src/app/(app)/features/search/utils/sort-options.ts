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
