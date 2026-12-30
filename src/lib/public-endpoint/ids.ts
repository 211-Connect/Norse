/** Resources one call may ask for: a page of local favorites. */
export const MAX_RESOURCE_IDS = 100;
/** Results one print may hold: several loaded pages of a search. */
export const MAX_PRINT_IDS = 500;

const MAX_ID_LENGTH = 200;

/** The distinct ids of a client's list, or null when it is not acceptable. */
export function acceptedIds(ids: unknown, max: number): string[] | null {
  if (!Array.isArray(ids) || ids.length > max) return null;
  const present = ids.filter(Boolean);
  return present.every(
    (id) => typeof id === 'string' && id.length <= MAX_ID_LENGTH,
  )
    ? [...new Set<string>(present)]
    : null;
}
