import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  questionDock,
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

test('a question stays in the flow until it meets the bar', () => {
  assert.equal(questionDock({ top: 87, bottom: 400 }, 87, 64), 'flow');
});

test('a question stops at the bar and shrinks with the scroll', () => {
  assert.equal(questionDock({ top: 40, bottom: 340 }, 87, 64), 'docked');
});

test('a question turns slim when only the slim height is left', () => {
  assert.equal(questionDock({ top: -200, bottom: 151 }, 87, 64), 'pinned');
  assert.equal(questionDock({ top: -900, bottom: -600 }, 87, 64), 'pinned');
});
