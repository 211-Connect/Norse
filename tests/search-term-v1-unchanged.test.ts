import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { DEFAULT_SEARCH_CARD_LAYOUT } from '../src/app/(app)/features/search/types/card-layout-config';

const ids = (l: { componentId: string }[]) => l.map((c) => c.componentId);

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
  assert.match(s, /<Fragment key=\{result\._id\}>\{card\}<\/Fragment>/);
});
