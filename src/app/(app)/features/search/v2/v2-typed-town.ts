import type { V2Changes, V2LocationRegion, V2Response } from './v2-contract';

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

const wordsOf = (text: string) =>
  ` ${text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .join(' ')} `;

/** The corrected search text, when it spells out a town the line offers. */
export function townCorrectionOf(
  line: TypedTownLine,
  corrected: string | undefined,
): string | undefined {
  if (line.kind !== 'offer' || !corrected) return undefined;
  const words = wordsOf(corrected);
  return line.places.some((place) => words.includes(wordsOf(place.name)))
    ? corrected
    : undefined;
}

export const undoTownChanges = (): V2Changes => ({ town: 'off' });

export const pickTownChanges = (
  place: V2LocationRegion,
  correction?: string,
): V2Changes => ({
  location: place.name,
  coords: null,
  region: place.id,
  ...(correction && { query: correction, query_label: correction }),
  town: 'off',
});
