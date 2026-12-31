import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cacheService } from '../src/cacheService';
import { stableHash, withCache } from '../src/utilities/withCache';

process.env.API_URL = 'https://services.test.invalid/norse-api/v1';

const TENANT = 'tenant-classic-pins';

test('classic pins keep their key, their 6 hours, and only the whole directory is saved', async (t) => {
  await withCache(
    `tenant:${TENANT}`,
    async () => ({ api: { apiKey: 'test-key' } }),
    { memory: true, redis: false },
  );
  const saved: [string, number][] = [];
  t.mock.method(cacheService, 'getBuffer', async () => null);
  t.mock.method(
    cacheService,
    'set',
    async (key: string, _value: unknown, ttl: number) => {
      saved.push([key, ttl]);
    },
  );
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ total: 0, truncated: false, pins: [] }),
  );
  const { findResourcePins } =
    await import('../src/app/(app)/shared/services/search-pins-service');

  assert.deepEqual(await findResourcePins({}, 'en', TENANT), []);
  assert.deepEqual(await findResourcePins({ query: 'food' }, 'en', TENANT), []);

  const request = { locale: 'en', tenant_id: TENANT };
  assert.deepEqual(saved, [
    [`search_pins:${TENANT}:en:${stableHash(request)}`, 6 * 60 * 60],
  ]);
});
