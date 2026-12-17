/**
 * Which live landing pages a count run searches (docs/landing-pages.md,
 * "Warm-up and count job"). Every count is a search on Norse-API and
 * Elasticsearch, which serve visitors too, so a run searches only what it
 * needs:
 *
 * - `all`: every page (Recount results).
 * - `new`: pages never counted (after Apply changes); the rest keep their
 *   stored count.
 * - `slice`: the nightly run. Every page never counted, then the pages
 *   counted longest ago, up to a `1 / days` share of the tenant's pages, so
 *   each page is counted again at least every `days` nights and each night
 *   carries about the same load.
 */
export type RecountMode = 'all' | 'new' | 'slice';

export type CountedPage = { countedAt?: string | null };

/** The nightly slice's default: every page counted again within a week. */
export const DEFAULT_RECOUNT_DAYS = 7;

export function pagesToCount<Page extends CountedPage>(
  pages: Page[],
  mode: RecountMode,
  days = DEFAULT_RECOUNT_DAYS,
): Page[] {
  if (mode === 'all') return pages;
  const uncounted = pages.filter((page) => !page.countedAt);
  if (mode === 'new') return uncounted;

  const share = Math.ceil(pages.length / Math.max(1, Math.floor(days)));
  const oldest = pages
    .filter((page) => page.countedAt)
    .sort((a, b) => Date.parse(a.countedAt!) - Date.parse(b.countedAt!))
    .slice(0, Math.max(0, share - uncounted.length));
  return [...uncounted, ...oldest];
}

/**
 * A positive whole number from an environment variable, else the
 * default (unset, empty, `0`, negative or not a number).
 */
export function positiveIntFromEnv(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number.parseInt(value ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
