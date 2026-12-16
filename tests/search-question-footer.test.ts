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

test('the find-page footer holds Show more, and None of these and Skip to results leave once an answer is ticked', () => {
  const footer = guide.slice(guide.indexOf('{showBottomBar('));
  assert.match(footer, /\{showMore\}/);
  assert.match(footer, /\(canSkip \|\| onPage\) && picks\.length === 0/);
  assert.equal(guide.match(/data-testid="show-more-options"/g)?.length, 1);
});

test('the results-page question has no Skip button', () => {
  assert.doesNotMatch(refine, />\s*Skip\s*</);
});

test('the results-page footer holds Show more before and after a pick', () => {
  assert.equal(refine.match(/\{showMore\}|&& showMore\}/g)?.length, 2);
  assert.equal(refine.match(/data-testid="show-more-options"/g)?.length, 1);
});

test('the find-page location input is 56 px with 18 px text, and its button matches on a computer', () => {
  assert.match(guide, /large=\{onPage\}/);
  assert.match(locationBar, /large && 'h-14 text-lg'/);
  assert.match(locationBar, /large && 'sm:h-14'/);
});
