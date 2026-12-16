import { isRegionId } from '@/types/areaSearch';

export type RadiusPhrase = { key: string; fallback: string; count?: number };

const REGION_PHRASES = {
  place: ['within_city', 'within city limits'],
  county: ['within_county', 'within county lines'],
  zip: ['within_zip', 'within this ZIP code'],
  state: ['within_state', 'within the state'],
} as const;

export function radiusPhrase(
  region: string | null | undefined,
  miles: number,
): RadiusPhrase {
  if (isRegionId(region)) {
    if (miles > 0) {
      return {
        key: 'search.radius_around',
        fallback: 'within {{count}} miles',
        count: miles,
      };
    }
    const kind = region!.split(':')[0] as keyof typeof REGION_PHRASES;
    const [key, fallback] = REGION_PHRASES[kind];
    return { key: `search.${key}`, fallback };
  }
  return miles > 0
    ? {
        key: 'search.radius_based_within',
        fallback: 'based within {{count}} miles of it',
        count: miles,
      }
    : { key: 'search.radius_any_distance', fallback: 'from any distance' };
}

export function radiusLead(
  region: string | null | undefined,
  miles: number,
): RadiusPhrase {
  if (isRegionId(region)) {
    return miles > 0
      ? { key: 'search.lead_and_places', fallback: 'and places' }
      : { key: 'search.lead_searching', fallback: 'searching' };
  }
  return miles > 0
    ? { key: 'search.lead_and_are', fallback: 'and are' }
    : { key: 'search.lead_and_come', fallback: 'and come' };
}
