import { ResourceDirectory } from '@/payload/payload-types';
import {
  DEFAULT_RADIUS,
  DEFAULT_RADIUS_MATCH,
  DEFAULT_UNLOCATED,
} from '@/types/areaSearch';

export function searchSettingsFrom(
  settings: ResourceDirectory['search']['searchSettings'] | undefined,
) {
  return {
    radiusOptions: settings?.radiusSelectValues ?? [],
    defaultRadius: settings?.defaultRadius ?? DEFAULT_RADIUS,
    searchEngine: settings?.searchEngine ?? 'classic',
    resultsLimit: settings?.resultsLimit ?? 25,
    pinnedResourcesMode: settings?.pinnedResourcesMode ?? 'boost',
    radiusMatch: settings?.radiusMatch ?? DEFAULT_RADIUS_MATCH,
    unlocatedInAreaSearch: settings?.unlocatedInAreaSearch ?? DEFAULT_UNLOCATED,
    groupV2ByService: settings?.groupV2ByService ?? true,
  };
}
