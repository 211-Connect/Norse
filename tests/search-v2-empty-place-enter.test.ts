import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { emptyPlaceEnter } from '../src/app/(app)/features/search/v2/landing';

const enter = { typed: '', highlighted: false, requireLocation: false };

test('Enter on an empty place box searches anywhere', () => {
  assert.equal(emptyPlaceEnter(enter), 'anywhere');
});

test('a site that requires a place asks for one', () => {
  assert.equal(emptyPlaceEnter({ ...enter, requireLocation: true }), 'ask');
});

test('typed text or a highlighted suggestion is left to the suggestion list', () => {
  assert.equal(emptyPlaceEnter({ ...enter, typed: 'Tacoma' }), 'ignore');
  assert.equal(emptyPlaceEnter({ ...enter, highlighted: true }), 'ignore');
});

test('wiring: the results place box handles Enter with it', () => {
  const box = readFileSync(
    'src/app/(app)/shared/components/search/search-inline-box.tsx',
    'utf8',
  );
  assert.match(box, /emptyPlaceEnter\(/);
  assert.match(box, /write\(CLEAR_LOCATION_CHANGES, \{ history: 'replace' \}\)/);
});
