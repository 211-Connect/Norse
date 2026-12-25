import { isRegionId } from '@/types/areaSearch';

export type RadiusPhrase = { key: string; fallback: string; count?: number };

export function radiusPhrase(
  region: string | null | undefined,
  miles: number,
): RadiusPhrase {
  if (miles <= 0) {
    return { key: 'search.add_radius', fallback: '+ Add a radius' };
  }
  return isRegionId(region)
    ? {
        key: 'search.radius_around',
        fallback: 'located within {{count}} miles',
        count: miles,
      }
    : {
        key: 'search.radius_based_within',
        fallback: 'located within {{count}} miles',
        count: miles,
      };
}

export function radiusLead(
  region: string | null | undefined,
  miles: number,
): RadiusPhrase | null {
  if (miles <= 0) return null;
  return isRegionId(region)
    ? { key: 'search.lead_and_places', fallback: 'and places' }
    : { key: 'search.lead_comma', fallback: ',' };
}

export function isPlaceComma(lead: RadiusPhrase): boolean {
  return lead.key === 'search.lead_comma';
}
