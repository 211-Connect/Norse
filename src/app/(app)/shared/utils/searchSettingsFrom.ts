import { ResourceDirectory } from '@/payload/payload-types';
import { DEFAULT_RADIUS_MATCH, DEFAULT_UNLOCATED } from '@/types/areaSearch';

export function searchSettingsFrom<
  Unset extends number | undefined = undefined,
>(
  settings: ResourceDirectory['search']['searchSettings'] | undefined,
  { unsetRadius }: { unsetRadius?: Unset } = {},
) {
  return {
    radiusOptions: settings?.radiusSelectValues ?? [],
    defaultRadius: settings?.defaultRadius ?? (unsetRadius as Unset),
    searchEngine: settings?.searchEngine ?? 'classic',
    resultsLimit: settings?.resultsLimit ?? 25,
    pinnedResourcesMode: settings?.pinnedResourcesMode ?? 'boost',
    radiusMatch: settings?.radiusMatch ?? DEFAULT_RADIUS_MATCH,
    unlocatedInAreaSearch: settings?.unlocatedInAreaSearch ?? DEFAULT_UNLOCATED,
    groupV2ByService: settings?.groupV2ByService ?? true,
  };
}
