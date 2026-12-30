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

import {
  asksLocationStep,
  LOCATION_STEP,
  skipLocationChanges,
} from '../src/app/(app)/features/search/v2/guide-rules';

test('Skip to results on the location question marks the step asked, so no blocking question follows', () => {
  const changes = skipLocationChanges(['food']);
  assert.deepEqual(changes, { asked: ['food', LOCATION_STEP] });
  const stillAsks = asksLocationStep({
    locationDone: (changes.asked as string[]).includes(LOCATION_STEP),
    isEmergency: false,
    used: 0,
    onPage: true,
    hasGuideQuestion: true,
    requireLocation: false,
  });
  assert.equal(stillAsks, false);
});

test('the skip button sends the location skip and goes to results', () => {
  assert.match(guide, /toResults\(skipLocationChanges\(asked\)\)/);
});
