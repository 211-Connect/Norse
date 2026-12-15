import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const guide = readFileSync(
  'src/app/(app)/shared/components/search/search-guide.tsx',
  'utf8',
);

test('the location question skips with one label: Skip to results', () => {
  assert.doesNotMatch(guide, /Not now|Skip question|guide-location-not-now/);
  assert.equal(guide.match(/data-testid="guide-see-results"/g)?.length, 1);
  assert.match(guide, /t\('v2_skip_to_results', 'Skip to results'\)/);
});
