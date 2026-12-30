import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  excludesEverywhere,
  hasSavedLocation,
  resultsBlockedWithoutPlace,
} from '../src/app/(app)/features/search/v2/guide-rules';

const read = (file: string) =>
  readFileSync(`src/app/(app)/shared/${file}`, 'utf8');

const everywhere = {
  urlLocation: null,
  urlCoords: null,
  searchLocation: 'Everywhere',
  searchCoordinates: null,
  searchRegion: null,
};

test('a site that requires a location does not count Everywhere as one', () => {
  assert.equal(
    hasSavedLocation({ ...everywhere, requireLocation: true }),
    false,
  );
  assert.equal(
    resultsBlockedWithoutPlace({ ...everywhere, requireLocation: true }),
    true,
  );
  assert.equal(hasSavedLocation(everywhere), true);
});

test('only a box that clears to empty on a site that requires a location, or a standalone bar, hides Everywhere', () => {
  const bar = { isStandalone: false, clearTo: 'empty' as const };
  assert.equal(excludesEverywhere({ ...bar, requireLocation: true }), true);
  assert.equal(excludesEverywhere({ ...bar, requireLocation: false }), false);
  assert.equal(
    excludesEverywhere({
      ...bar,
      clearTo: 'everywhere',
      requireLocation: true,
    }),
    false,
  );
  assert.equal(
    excludesEverywhere({
      ...bar,
      isStandalone: true,
      requireLocation: false,
    }),
    true,
  );
  assert.match(
    read('components/search/location-search-bar.tsx'),
    /excludesEverywhere\(\{/,
  );
  assert.match(
    read('hooks/api/use-locations.ts'),
    /everywhereIsFirst =\s*!excludeEverywhere &&/,
  );
});

test('only the find page offers Skip to results, and not on a required location step', () => {
  const guide = read('components/search/search-guide.tsx');
  assert.match(guide, /\{onPage && canSkip && picks\.length === 0 && \(/);
  assert.match(
    guide,
    /const showBar = picks\.length > 0 \|\| \(onPage && canSkip\);/,
  );
});
