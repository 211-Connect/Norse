import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isCacheablePinsQuery,
  isCacheableSearch,
} from '../src/app/(app)/shared/lib/common-search';
import type { FindResourcesQuery } from '../src/app/(app)/shared/services/search-service';
import { SearchEngine } from '../src/types/appConfig';
import {
  COMPRESS_MIN_BYTES,
  compressForCache,
  decompressFromCache,
} from '../src/utilities/cacheCompression';

const category: FindResourcesQuery = {
  queryType: 'taxonomy',
  query: 'BD-1800',
};
const engine: SearchEngine = 'classic';

test('isCacheableSearch: first page of a category search, everywhere or in a region', () => {
  assert.equal(isCacheableSearch(category, 1, engine), true);
  assert.equal(
    isCacheableSearch({ ...category, filters: { lang: [] } }, 1, engine),
    true,
    'an empty filter list is no filter',
  );
  assert.equal(
    isCacheableSearch(
      {
        ...category,
        region: 'county:53033',
        location: 'King County, WA',
        coordinates: [-122.3, 47.6],
      },
      1,
      engine,
    ),
    true,
    'a region search, with its display name and sort origin',
  );
});

test('isCacheableSearch: everything else is read but not written', () => {
  const cases: [string, FindResourcesQuery, number][] = [
    ['page 2', category, 2],
    ['text search', { queryType: 'text', query: 'food' }, 1],
    ['filters', { ...category, filters: { lang: ['es'] } }, 1],
    ['address', { ...category, location: 'Seattle' }, 1],
    ['coordinates', { ...category, coordinates: [-122.3, 47.6] }, 1],
    ['organization', { ...category, organizationId: 'org-1' }, 1],
  ];
  for (const [label, query, page] of cases) {
    assert.equal(isCacheableSearch(query, page, engine), false, label);
  }
});

test('isCacheableSearch: a landing page caches its first page, text topics too', () => {
  const text: FindResourcesQuery = {
    queryType: 'text',
    query: 'food',
    region: 'county:53033',
  };
  assert.equal(isCacheableSearch(text, 1, engine, { landing: true }), true);
  assert.equal(isCacheableSearch(text, 2, engine, { landing: true }), false);
  assert.equal(
    isCacheableSearch({ ...text, filters: { lang: ['es'] } }, 1, engine, {
      landing: true,
    }),
    false,
  );
});

test('isCacheablePinsQuery: the same rule for pins params', () => {
  const pins = { query: 'BD-1800', query_type: 'taxonomy', locale: 'en' };
  assert.equal(isCacheablePinsQuery(pins), true);
  assert.equal(
    isCacheablePinsQuery({ ...pins, region: 'county:53033', coords: '1,2' }),
    true,
  );
  assert.equal(isCacheablePinsQuery({ ...pins, coords: '1,2' }), false);
  assert.equal(isCacheablePinsQuery({ ...pins, query_type: 'text' }), false);
  assert.equal(isCacheablePinsQuery({ ...pins, query_type: 'hybrid' }), false);
  assert.equal(
    isCacheablePinsQuery({ ...pins, filters: { lang: ['es'] } }),
    false,
  );
  assert.equal(isCacheablePinsQuery({ ...pins, organization_id: 'o' }), false);
  assert.equal(
    isCacheablePinsQuery({ ...pins, query_type: 'text' }, { landing: true }),
    true,
  );
});

test('compressForCache: small values stay plain JSON', async () => {
  const json = JSON.stringify({ id: 'a' });
  const { value, compressed } = await compressForCache(json);
  assert.equal(compressed, false);
  assert.equal(value, json);
  assert.equal(await decompressFromCache(Buffer.from(json)), json);
});

test('compressForCache: large values are gzipped and read back unchanged', async () => {
  const json = JSON.stringify({
    results: Array.from({ length: 25 }, (_, i) => ({
      id: i,
      description: `Food pantry ${i} for families. `.repeat(40),
      name: 'Café ñandú 東京',
    })),
  });
  assert.ok(Buffer.byteLength(json) >= COMPRESS_MIN_BYTES);
  const { value, compressed } = await compressForCache(json);
  assert.equal(compressed, true);
  assert.ok(Buffer.isBuffer(value));
  assert.ok(value.length < Buffer.byteLength(json) / 4);
  assert.equal(await decompressFromCache(value as Buffer), json);
});
