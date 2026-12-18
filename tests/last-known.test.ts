import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { createLastKnown } from '../src/utilities/lastKnown';

const down = () => Promise.reject(new Error('CMS down'));

function memoryStore() {
  const values = new Map<string, string>();
  return {
    values,
    get: async (key: string) => values.get(key) ?? null,
    set: async (key: string, value: string) => {
      values.set(key, value);
    },
  };
}

describe('createLastKnown', () => {
  test('a failed fetch is answered with the last value, then recovers', async () => {
    const fallbacks: string[] = [];
    const lastKnown = createLastKnown({
      store: memoryStore(),
      onFallback: (key) => fallbacks.push(key),
    });
    assert.equal(await lastKnown('k', async () => 'v1'), 'v1');
    assert.equal(await lastKnown('k', down), 'v1');
    assert.deepEqual(fallbacks, ['k']);
    assert.equal(await lastKnown('k', async () => 'v2'), 'v2');
    assert.equal(await lastKnown('k', down), 'v2');
  });

  test('a new instance reads it from the shared store', async () => {
    const store = memoryStore();
    await createLastKnown({ store })('k', async () => 'v1');
    assert.equal(await createLastKnown({ store })('k', down), 'v1');
  });

  test('a hanging store does not delay a good fetch', async () => {
    const hang = () => new Promise<never>(() => {});
    const lastKnown = createLastKnown({ store: { get: hang, set: hang } });
    assert.equal(await lastKnown('k', async () => 'v1'), 'v1');
    assert.equal(await lastKnown('k', down), 'v1');
  });

  test('with nothing known the error is thrown, per key', async () => {
    const lastKnown = createLastKnown({ store: memoryStore() });
    await lastKnown('other', async () => 'v1');
    await assert.rejects(lastKnown('k', down), /CMS down/);
  });

  test('a failing store breaks neither a good fetch nor the error', async () => {
    const store = { get: down, set: down };
    const lastKnown = createLastKnown({ store });
    await assert.rejects(lastKnown('k', down), /CMS down/);
    assert.equal(await lastKnown('k', async () => 'v1'), 'v1');
    assert.equal(await lastKnown('k', down), 'v1');
  });
});
