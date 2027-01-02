import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isSearchOf } from '@/app/(app)/features/search/utils/v2-query-text';
import { withNewPlace } from '@/app/(app)/features/search/v2/landing';

const current = new URLSearchParams(
  'query=Food+Bank&organization_id=org-1&filters%5Bage%5D=adult&sort=name&urgency=U-3&location=Seattle&coords=-122.3,47.6&distance=10&region=r-1&radius_match=borders&page=3',
);

const after = (built: string) =>
  new URLSearchParams(withNewPlace(current, built));

test('a new place keeps every choice and writes only the place', () => {
  const next = after(
    '/search?query=Food+Bank&location=Olympia&coords=-122.9,47.0&distance=25',
  );

  assert.equal(next.get('organization_id'), 'org-1');
  assert.equal(next.get('filters[age]'), 'adult');
  assert.equal(next.get('sort'), 'name');
  assert.equal(next.get('urgency'), 'U-3');
  assert.equal(next.get('location'), 'Olympia');
  assert.equal(next.get('coords'), '-122.9,47.0');
  assert.equal(next.get('distance'), '25');
  assert.equal(next.has('page'), false);
});

test('a new place drops the parts of the old place that it lacks', () => {
  const next = after('/search?query=Food+Bank&location=Everywhere');

  assert.equal(next.get('location'), 'Everywhere');
  for (const key of ['coords', 'distance', 'region', 'radius_match']) {
    assert.equal(next.has(key), false, key);
  }
});

test('a picked place stops a town in the text, no place does not', () => {
  const picked = after('/search?query=Food+Bank&location=Olympia&region=r-2');

  assert.equal(picked.get('town'), 'off');
  assert.equal(after('/search?query=Food+Bank').has('town'), false);
});

test('a topic page is the search of its code and of its name', () => {
  const topic = new URLSearchParams(
    'query=BD-1800&query_type=taxonomy&query_label=Food',
  );

  assert.equal(isSearchOf(topic, 'BD-1800'), true);
  assert.equal(isSearchOf(topic, 'Food'), true);
  assert.equal(isSearchOf(topic, 'Housing'), false);
  assert.equal(isSearchOf(new URLSearchParams('taxonomy=BD-1800'), ''), true);
});
