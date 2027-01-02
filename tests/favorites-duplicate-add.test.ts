import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const requestContext: Record<string, string> = {
  '/authHeaders': 'export const getAuthHeaders=async()=>({})',
  './getTenantApiKey': 'export const getTenantApiKey=async()=>null',
};

registerHooks({
  resolve: (specifier, context, next) => {
    const stub = Object.entries(requestContext).find(([end]) =>
      specifier.endsWith(end),
    )?.[1];
    return stub
      ? { url: `data:text/javascript,${stub}`, shortCircuit: true }
      : next(specifier, context);
  },
});

const respondWith = (status: number) => {
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ statusCode: status }), {
      status,
      headers: { 'content-type': 'application/json' },
    });
};

const addTwice = async () => {
  const { addToFavoriteList } =
    await import('../src/app/(app)/shared/serverActions/favorites/addToFavoriteList');
  return addToFavoriteList(
    { resourceId: 'r1', favoriteListId: 'l1' },
    'tenant',
  );
};

test('adding a saved resource again reports that it is already in the list', async () => {
  respondWith(409);
  assert.equal(await addTwice(), null);
});

test('another failed add is still an error', async () => {
  respondWith(500);
  await assert.rejects(addTwice());
});
