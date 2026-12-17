import type { V2Changes, V2LocationRegion, V2Response } from './v2-contract';

export type TownSource = { typedTownV2?: unknown };

export function addTown(
  outgoing: URLSearchParams,
  search: TownSource | null | undefined,
): void {
  if (search?.typedTownV2 !== true || outgoing.get('town') === 'off') {
    outgoing.set('town', 'off');
  } else {
    outgoing.delete('town');
  }
}

export type TypedTownLine =
  | { kind: 'applied'; place: string; state?: string }
  | { kind: 'offer'; places: V2LocationRegion[] };

const MAX_OFFERS = 3;

export const placeName = (place: V2LocationRegion) =>
  place.state && !place.name.includes(place.state)
    ? `${place.name}, ${place.state}`
    : place.name;

export function typedTownLine(
  data: Pick<V2Response, 'location_used' | 'location_note'> | null | undefined,
): TypedTownLine | null {
  const note = data?.location_note;
  const places = (note?.options ?? []).map((option) => option.region);
  if (note?.type === 'offer' && places.length > 0) {
    return { kind: 'offer', places: places.slice(0, MAX_OFFERS) };
  }
  const used = data?.location_used;
  if (
    used?.source === 'query' &&
    !used.town_lookup_failed &&
    used.region?.name
  ) {
    const { name, state } = used.region;
    return { kind: 'applied', place: name, ...(state && { state }) };
  }
  return null;
}

export const undoTownChanges = (): V2Changes => ({ town: 'off' });

export const pickTownChanges = (place: V2LocationRegion): V2Changes => ({
  location: place.name,
  coords: null,
  region: place.id,
  town: 'off',
});
