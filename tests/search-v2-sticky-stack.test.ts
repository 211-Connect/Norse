import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  searchBarSticks,
  stackBottom,
} from '../src/app/(app)/shared/lib/sticky-stack';

test('the search bar sticks only when the form meets the header', () => {
  assert.equal(searchBarSticks(90, 77), false);
  assert.equal(searchBarSticks(39, 39), false);
  assert.equal(searchBarSticks(38, 39), true);
});

test('the stack under the header is the header bottom plus the bar', () => {
  assert.equal(stackBottom(39, 48), 87);
  assert.equal(stackBottom(-20, 48), 48);
  assert.equal(stackBottom(120, 96), 216);
});
