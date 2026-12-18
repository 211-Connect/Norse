import type { JSONFieldValidation } from 'payload';

const REGION_ID = /^(state:[A-Z]{2}|county:\d{5}|place:\d{7})$/;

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
      typeof region?.id !== 'string' ||
      !REGION_ID.test(region.id) ||
      !['state', 'county', 'place'].includes(region.type as string) ||
      typeof region.name !== 'string' ||
      typeof region.state !== 'string'
    ) {
      return `Invalid region: ${JSON.stringify(region)}`;
    }
  }
  return true;
};
