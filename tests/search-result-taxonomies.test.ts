// Search results carry only the code and name of each category: descriptions
// and old codes are never shown and made up most of a cached page of results.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { hitToResult } from '../src/app/(app)/features/search/v2/v2-results';
import { withCache } from '../src/utilities/withCache';

// `constants.ts` reads API_URL at module load; the service is imported below.
process.env.API_URL = 'https://services.test.invalid/norse-api/v1';

const TENANT = 'tenant-taxonomies';
const hit = (id: string, taxonomies?: unknown) => ({
  _id: id,
  _source: { name: id, service: { name: id }, taxonomies },
});
const FULL = [
  {
    code: 'BD-1800.2000',
    old_codes: ['BD-180'],
    name: 'Food Pantries',
    description: 'Programs that acquire food products. '.repeat(20),
  },
];
const SLIM = [{ code: 'BD-1800.2000', name: 'Food Pantries' }];

test('v1 results keep only the code and name of a category', async (t) => {
  // A cached tenant keeps getApiHeaders() from initialising Payload.
  await withCache(
    `tenant:${TENANT}`,
    async () => ({ api: { apiKey: 'test-key' } }),
    { memory: true, redis: false },
  );
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      search: { hits: { total: 2, hits: [hit('a', FULL), hit('b')] } },
      facets: [],
    }),
  );
  const { findResources } =
    await import('../src/app/(app)/shared/services/search-service');
  const result = await findResources(
    { query: 'BD-1800.2000', queryType: 'taxonomy' },
    'en',
    1,
    25,
    TENANT,
    'classic',
  );
  const results = result?.results ?? [];
  assert.equal(results.length, 2);
  assert.deepEqual(results[0].taxonomies, SLIM);
  assert.ok(!('taxonomies' in results[1]), 'no categories: no field');
});

test('v2 results keep only the code and name of a category', () => {
  assert.deepEqual(hitToResult(hit('a', FULL) as never).taxonomies, SLIM);
  assert.ok(!('taxonomies' in hitToResult(hit('b') as never)));
});
