import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const load = createRequire(import.meta.filename);
let apiStatus = 201;

const apiPath = load.resolve('../src/lib/api');
load.cache[apiPath] = {
  id: apiPath,
  filename: apiPath,
  loaded: true,
  exports: {
    getApiHeaders: async () => ({}),
    favoriteListApiClient: {
      favoriteListControllerSyncLocalList: async () => {
        const response = { status: apiStatus, ok: apiStatus < 400 };
        if (!response.ok) throw response;
        return response;
      },
    },
  },
} as unknown as NodeJS.Module;

const { syncLocalFavoriteList } = load(
  '../src/app/(app)/shared/serverActions/favorites/syncLocalFavoriteList',
) as typeof import('../src/app/(app)/shared/serverActions/favorites/syncLocalFavoriteList');

for (const [status, expected] of [
  [201, 'created'],
  [204, 'exists'],
  [500, 'failed'],
  [401, 'failed'],
] as const) {
  test(`a ${status} answer of the sync is reported as ${expected}`, async () => {
    apiStatus = status;
    assert.equal(await syncLocalFavoriteList(['a1'], 'tenant'), expected);
  });
}
