import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { DEFAULT_SEARCH_CARD_LAYOUT } from '../src/app/(app)/features/search/types/card-layout-config';
import { searchTermFromUrl } from '../src/app/(app)/shared/lib/search-term-from-url';

const ids = (l: { componentId: string }[]) => l.map((c) => c.componentId);

const url = { query: 'food', queryLabel: '', queryType: '' };

test('v2 off: a link with query and no query_label shows no words (v1 as on development)', () => {
  assert.equal(searchTermFromUrl({ ...url, v2: false }), '');
  assert.equal(searchTermFromUrl({ ...url, queryType: 'text', v2: false }), '');
});

test('v2 off: query_label still wins, as in v1', () => {
  assert.equal(
    searchTermFromUrl({ ...url, queryLabel: 'Food help', v2: false }),
    'Food help',
  );
});

test('v2 on: query shows when there is no query_label; taxonomy codes do not', () => {
  assert.equal(searchTermFromUrl({ ...url, v2: true }), 'food');
  assert.equal(
    searchTermFromUrl({ ...url, queryType: 'hybrid', v2: true }),
    'food',
  );
  assert.equal(
    searchTermFromUrl({ ...url, queryType: 'taxonomy', v2: true }),
    '',
  );
});

test('search-state-sync passes the tenant switch to the helper', () => {
  const s = readFileSync(
    'src/app/(app)/shared/components/search-state-sync.tsx',
    'utf8',
  );
  assert.match(
    s,
    /searchTermFromUrl\(\{[^}]*v2: appConfig\.featureFlags\.enableV2Api/,
  );
});

test("v1 default card layout keeps the development order (What's Here after the description)", () => {
  const v1 = ids(DEFAULT_SEARCH_CARD_LAYOUT);
  assert.ok(v1.indexOf('categories') > v1.indexOf('description'));
  assert.deepEqual(v1, [
    'badges',
    'resourceName',
    'serviceName',
    'address',
    'phone',
    'website',
    'description',
    'categories',
    'separator',
    'actionButtons',
  ]);
});

test('render-results: the card wrapper element exists only with the v2 switch on', () => {
  const s = readFileSync(
    'src/app/(app)/features/search/components/render-results-v2.tsx',
    'utf8',
  );
  assert.match(s, /return v2 \? \(\s*<div[\s\S]*?data-search-result/);
  assert.match(
    s,
    /<Fragment key=\{result\._id\}>\s*\{card\}\s*\{crisisMoreBlock\}\s*<\/Fragment>/,
  );
});
