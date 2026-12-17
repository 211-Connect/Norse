import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string) =>
  readFileSync(path.join(ROOT, 'src/app/(app)', file), 'utf8');

const guide = read('shared/components/search/search-guide.tsx');
const refine = read('features/search/components/search-follow-up.tsx');
const locationBar = read('shared/components/search/location-search-bar.tsx');

test('Show more sits under the answers and stays after a pick on /find', () => {
  const footer = guide.slice(guide.indexOf('{showBottomBar('));
  assert.doesNotMatch(footer, /\{showMore\}/);
  assert.match(footer, /onPage && canSkip && picks\.length === 0/);
  assert.match(guide, /\(hiddenCount > 0 \|\| foldsOther\) && \(\s*<Button/);
  assert.match(refine, /&& !touched && \(/);
  assert.equal(guide.match(/data-testid="show-more-options"/g)?.length, 1);
});

test('a closed question line counts the answers it cuts off', () => {
  assert.match(refine, /option-card'\) clipped \+= 1/);
  assert.match(refine, /\+\{clippedCount\}/);
});

test('the Add your location bubble leaves when the map moves', () => {
  const bubble = read('shared/components/map/maplibre/use-location-bubble.tsx');
  assert.match(bubble, /map\.on\('movestart', remove\)/);
});

test('the results-page question has no Skip button', () => {
  assert.doesNotMatch(refine, />\s*Skip\s*</);
});

test('the find-page location input is 56 px with 18 px text, and its button matches on a computer', () => {
  assert.match(guide, /large=\{onPage\}/);
  assert.match(locationBar, /large && 'h-14 text-lg'/);
  assert.match(locationBar, /large && 'sm:h-14'/);
});
