/**
 * A relationship's id whether or not it is populated, as a string; null when
 * empty. Payload's `extractID` throws on an empty one.
 */
export const relationId = (value: unknown): string | null => {
  if (value && typeof value === 'object' && 'id' in value) {
    return String((value as { id: unknown }).id);
  }
  return value === null || value === undefined || value === ''
    ? null
    : String(value);
};
