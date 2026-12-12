export const CATEGORY_LIMIT = 6;

const HSIS_TARGET_POPULATION_PREFIX = 'Y';
const HSIS_ISSUE_PREFIX = 'YZ';

export function splitAudienceTerms<T extends { code?: string | null }>(
  terms: readonly T[],
): { services: T[]; audiences: T[] } {
  const services: T[] = [];
  const audiences: T[] = [];
  for (const term of terms) {
    const forPeople =
      term.code?.startsWith(HSIS_TARGET_POPULATION_PREFIX) &&
      !term.code.startsWith(HSIS_ISSUE_PREFIX);
    (forPeople ? audiences : services).push(term);
  }
  return { services, audiences };
}

export function limitList<T>(
  list: readonly T[],
  expanded: boolean,
): { shown: T[]; hidden: number } {
  const shown = expanded ? [...list] : list.slice(0, CATEGORY_LIMIT);
  return { shown, hidden: list.length - shown.length };
}

export function isLongList(list: readonly unknown[]): boolean {
  return list.length > CATEGORY_LIMIT;
}
