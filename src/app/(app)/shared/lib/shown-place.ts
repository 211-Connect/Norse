const COUNTRY_SUFFIX = /,\s*(United States( of America)?|USA|Estados Unidos)$/i;

const STREET_ADDRESS = /^\d+\S*\s+\p{L}/u;

/** The place as the search box names it: an area by its whole name, an address by its street. */
export function shownPlaceOf<T extends string | null | undefined>(
  place: T,
  { isArea }: { isArea: boolean },
): T {
  const local = place?.replace(COUNTRY_SUFFIX, '');
  const isAddress = !isArea && Boolean(local) && STREET_ADDRESS.test(local!);
  return (isAddress ? local!.split(',')[0] : local) as T;
}
