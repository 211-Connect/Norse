import type { AppConfig } from '@/types/appConfig';

export type SavedSearchLabel =
  | 'topic'
  | 'taxonomy'
  | 'query'
  | 'organization_id'
  | 'filters'
  | 'age'
  | 'location'
  | 'region'
  | 'coords'
  | 'distance';

export type SavedSearchRow = {
  key: string;
  label: SavedSearchLabel | { name: string };
  value: string;
};

const joined = (value: unknown) =>
  (Array.isArray(value) ? value : [value]).map(String).join(', ');

/**
 * What a person reads for a stored search: names where the search holds one,
 * and the stored value only where no name stands for it. Display only.
 */
export function savedSearchRows(
  params: Record<string, unknown>,
  title: string | undefined,
  facets: AppConfig['search']['facets'] = [],
): SavedSearchRow[] {
  const rows: SavedSearchRow[] = [];
  const add = (key: string, label: SavedSearchRow['label'], value: unknown) => {
    if (value === undefined || value === null || value === '') return;
    rows.push({ key, label, value: joined(value) });
  };

  const codes = params.query_type === 'taxonomy' ? params.query : undefined;
  const topic = title && title !== params.query ? title : undefined;
  if (codes !== undefined) {
    add('query', topic ? 'topic' : 'taxonomy', topic ?? codes);
  } else {
    add('query', 'query', params.query);
    add('taxonomy', 'taxonomy', params.taxonomy);
  }
  if (params.organization_id) {
    add('organization_id', 'organization_id', title || params.organization_id);
  }
  Object.entries((params.filters ?? {}) as Record<string, unknown>).forEach(
    ([facet, value]) => {
      const name = facets?.find((item) => item.facet === facet)?.name;
      add(`filters.${facet}`, name ? { name } : 'filters', value);
    },
  );
  add('age', 'age', params.age);
  if (params.location) add('location', 'location', params.location);
  else {
    add('region', 'region', params.region);
    add('coords', 'coords', params.coords);
  }
  if (Number(params.distance) > 0) {
    add('distance', 'distance', params.distance);
  }
  return rows;
}
