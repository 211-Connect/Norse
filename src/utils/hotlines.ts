import type { ResourceDirectory } from '@/payload/payload-types';
import type { HybridSearchConfigCache } from '@/types/hybridSearchConfig';

type SearchSettingsHotlines = NonNullable<
  NonNullable<ResourceDirectory['search']>['searchSettings']
>['hotlines'];

export const MAX_HOTLINES = 4;

export function toCacheHotlines(
  hotlines: SearchSettingsHotlines | null | undefined,
): HybridSearchConfigCache['hotlines'] {
  return (hotlines ?? [])
    .map((h) => ({
      label: (h.label ?? '').trim(),
      number: (h.number ?? '').trim(),
    }))
    .filter((h) => h.label !== '' && h.number !== '')
    .slice(0, MAX_HOTLINES);
}

export function searchHotlinesFor(
  enableV2Api: boolean | null | undefined,
  hotlines: SearchSettingsHotlines | null | undefined,
): { hotlines?: HybridSearchConfigCache['hotlines'] } {
  return enableV2Api ? { hotlines: toCacheHotlines(hotlines) } : {};
}
