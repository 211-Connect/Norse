import assert from 'node:assert/strict';
import { test } from 'node:test';

import { v2Searching } from '../src/app/(app)/features/search/v2/v2-results';

test('idle page is not searching', () => {
  assert.equal(
    v2Searching({ isFetching: false, isWriting: false, navigating: false }),
    false,
  );
});

test('a new query submitted from the results bar is searching before the URL changes', () => {
  assert.equal(
    v2Searching({ isFetching: false, isWriting: false, navigating: true }),
    true,
  );
});

test('fetching or writing an answer is searching', () => {
  assert.equal(
    v2Searching({ isFetching: true, isWriting: false, navigating: false }),
    true,
  );
  assert.equal(
    v2Searching({ isFetching: false, isWriting: true, navigating: false }),
    true,
  );
});

test('two writers share the navigating state: it stays on until both settle', async () => {
  const { createStore } = await import('jotai');
  const { v2NavigatingAtom, v2NavigatingCountAtom } = await import(
    '../src/app/(app)/features/search/v2/use-v2-search'
  );
  const store = createStore();
  const inc = () => store.set(v2NavigatingCountAtom, (c) => c + 1);
  const dec = () => store.set(v2NavigatingCountAtom, (c) => c - 1);
  inc();
  inc();
  dec();
  assert.equal(store.get(v2NavigatingAtom), true);
  dec();
  assert.equal(store.get(v2NavigatingAtom), false);
});
