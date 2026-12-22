import type { JSONFieldValidation } from 'payload';

import { isPageRegionId } from '@/types/areaSearch';

/**
 * A region picker's stored selection (`RegionPickerField`) must be a list of
 * regions the readers understand: used by the Landing Pages and Guides tabs
 * and guide templates' ready-made areas.
 */
export const validateRegions: JSONFieldValidation = (value) => {
  if (value === null || value === undefined) return true;
  if (!Array.isArray(value)) return 'Regions must be a list.';
  for (const region of value as Record<string, unknown>[]) {
    if (
      !isPageRegionId(region?.id) ||
      !['state', 'county', 'place'].includes(region.type as string) ||
      typeof region.name !== 'string' ||
      typeof region.state !== 'string'
    ) {
      return `Invalid region: ${JSON.stringify(region)}`;
    }
  }
  return true;
};
