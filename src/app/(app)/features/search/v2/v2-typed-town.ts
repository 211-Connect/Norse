import { searchDistance } from '@/types/areaSearch';

import { locationChanges } from './landing';
import type { V2Changes, V2LocationRegion, V2Response } from './v2-contract';

export type TypedTownLine =
  | { kind: 'applied'; place: string; state?: string; isAddress?: true }
  | { kind: 'offer'; places: V2LocationRegion[] }
  | { kind: 'replaced'; place: string };

const MAX_OFFERS = 3;

const isAddress = (place: V2LocationRegion) => place.type === 'address';

const pointOf = ({
  centroid,
}: V2LocationRegion): [number, number] | undefined =>
  centroid && [centroid.lng, centroid.lat];

export type TypedAddress = {
  place: V2LocationRegion;
  point: [number, number];
  miles: number;
};

export function typedAddressOf(
  data: Pick<V2Response, 'location_used'> | null | undefined,
  defaultRadius: unknown,
): TypedAddress | null {
  const used = data?.location_used;
  const place = used?.source === 'query' ? used.region : undefined;
  const point = place && isAddress(place) ? pointOf(place) : undefined;
  if (!place || !point) return null;
  return {
    place,
    point,
    miles: searchDistance(String(defaultRadius ?? ''), false) ?? 0,
  };
}

export const placeName = (place: V2LocationRegion) =>
  place.state && !place.name.includes(place.state)
    ? `${place.name}, ${place.state}`
    : place.name;

type PlaceAnswer = Pick<V2Response, 'location_used' | 'location_note'>;

export type AppliedPlaceLine = Extract<TypedTownLine, { kind: 'applied' }>;

export function appliedPlaceLine(
  data: PlaceAnswer | null | undefined,
): AppliedPlaceLine | null {
  const used = data?.location_used;
  if (
    used?.source !== 'query' ||
    used.town_lookup_failed ||
    !used.region?.name
  ) {
    return null;
  }
  const { name, state } = used.region;
  return {
    kind: 'applied',
    place: name,
    ...(state && { state }),
    ...(isAddress(used.region) && { isAddress: true as const }),
  };
}

export function typedTownLine(
  data: PlaceAnswer | null | undefined,
): TypedTownLine | null {
  const note = data?.location_note;
  const places = (note?.options ?? []).map((option) => option.region);
  if (note?.type === 'offer' && places.length > 0) {
    if (note.reason === 'replaced') {
      return { kind: 'replaced', place: places[0].name };
    }
    return { kind: 'offer', places: places.slice(0, MAX_OFFERS) };
  }
  return appliedPlaceLine(data);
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

export const redoTownChanges = (): V2Changes => ({ town: null });

const addressChanges = (place: V2LocationRegion): V2Changes => ({
  ...locationChanges(placeName(place), pointOf(place), place.id),
  distance: null,
});

export const pickTownChanges = (
  place: V2LocationRegion,
  correction?: string,
): V2Changes => ({
  ...(isAddress(place)
    ? addressChanges(place)
    : locationChanges(place.name, null, place.id)),
  ...(correction && { query: correction, query_label: correction }),
  town: 'off',
});

export const addressDistanceChanges = (
  { place }: TypedAddress,
  distance: string,
): V2Changes => ({ ...pickTownChanges(place), distance });
