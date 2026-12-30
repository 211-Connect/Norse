/**
 * What the radius of an area search reaches (`radius_match` with `region` and
 * `distance` on Norse API GET /search): resources located within that many
 * miles of the area, or resources whose service area reaches into it. See
 * docs/area-search.md.
 */
export const RADIUS_MATCH_VALUES = ['located', 'serving'] as const;
export type RadiusMatch = (typeof RADIUS_MATCH_VALUES)[number];

export const DEFAULT_RADIUS = 10;

export const DEFAULT_RADIUS_MATCH: RadiusMatch = 'located';

export const isRadiusMatch = (value: unknown): value is RadiusMatch =>
  (RADIUS_MATCH_VALUES as readonly unknown[]).includes(value);

/** The most miles past its outline an area can be searched (Norse API limit). */
export const MAX_AREA_DISTANCE_MI = 100;

/**
 * Miles past the outline an area search sends: a whole number from 1 to
 * {@link MAX_AREA_DISTANCE_MI}, or `undefined` for the area only.
 */
export function areaDistance(distance?: string | number | null) {
  const miles = Math.floor(Number(distance));
  if (!Number.isFinite(miles) || miles <= 0) return undefined;
  return Math.min(miles, MAX_AREA_DISTANCE_MI);
}

/** The most miles an address search can reach (the radius control's limit). */
export const MAX_ADDRESS_DISTANCE_MI = 999;

/**
 * The radius the control shows and the request sends: a whole number of miles
 * from 1 up to the limit of the search kind, or `undefined` for none.
 */
export function searchDistance(
  distance: string | number | null | undefined,
  isArea: boolean,
) {
  const miles = Math.floor(Number(distance));
  const max = isArea ? MAX_AREA_DISTANCE_MI : MAX_ADDRESS_DISTANCE_MI;
  if (!Number.isFinite(miles) || miles <= 0 || miles > max) return undefined;
  return miles;
}

/**
 * Which resources with neither an address nor a service area an area search
 * also lists, in every area: none, only virtual services, or all of them.
 */
export const UNLOCATED_VALUES = ['none', 'virtual', 'all'] as const;
export type Unlocated = (typeof UNLOCATED_VALUES)[number];

export const DEFAULT_UNLOCATED: Unlocated = 'virtual';

/**
 * `state:WA`, `county:53033`, `place:5363000` (Census place),
 * `place:gnis:01522828` (GNIS community, not a Census place) or `zip:98101`.
 */
export const REGION_ID_PATTERN =
  /^(state:[A-Z]{2}|county:\d{5}|place:(\d{7}|gnis:\d{8})|zip:\d{5})$/;

export const isRegionId = (value: unknown): value is string =>
  typeof value === 'string' && REGION_ID_PATTERN.test(value);

/** A region that can have its own page (landing pages, guides): no ZIP codes. */
export const isPageRegionId = (value: unknown): value is string =>
  isRegionId(value) && !value.startsWith('zip:');
