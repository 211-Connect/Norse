import assert from 'node:assert/strict';
import test from 'node:test';

import {
  isRequestPending,
  requestStillOpen,
  type RequestedFilters,
} from '../src/app/(app)/features/search/components/filter/filter-request';

const before = JSON.stringify({ focus_population: ['Hispanic'] });
const after = JSON.stringify({
  focus_population: ['Hispanic', 'Veterans'],
});
const click: RequestedFilters = {
  onUrl: before,
  filters: { focus_population: ['Hispanic', 'Veterans'] },
};

test('a filter click shows its filters while the URL has not moved', () => {
  assert.equal(requestStillOpen(click, before), click);
});

test('the request closes once the URL moves', () => {
  assert.equal(requestStillOpen(click, after), null);
});

test('Back to the URL before the click shows the URL filters, not the old click', () => {
  const kept = requestStillOpen(click, after);
  assert.equal(requestStillOpen(kept, before), null);
});

test('a click waits for the URL', () => {
  assert.equal(
    isRequestPending(click, { focus_population: ['Hispanic'] }),
    true,
  );
  assert.equal(isRequestPending(null, {}), false);
});

test('a choice ticked and unticked before the URL moves waits for nothing', () => {
  const undone = { onUrl: '{}', filters: { focus_population: [] } };
  assert.equal(isRequestPending(undone, {}), false);
});
