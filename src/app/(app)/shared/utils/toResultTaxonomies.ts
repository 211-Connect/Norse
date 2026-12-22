import type { Taxonomy } from '@/types/resource';

/**
 * A search hit's categories with only what cards and badges use. The index
 * also has each category's full description and old codes: repeated on every
 * result, they were up to three quarters of a page of results, in Redis and
 * in the page's HTML (docs/caching.md).
 */
export function toResultTaxonomies(taxonomies: unknown): Taxonomy[] | null {
  if (!Array.isArray(taxonomies)) return null;
  return taxonomies
    .filter((taxonomy) => taxonomy && typeof taxonomy === 'object')
    .map(({ code, name }) => ({ code, name }));
}
