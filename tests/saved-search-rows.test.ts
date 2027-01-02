import assert from 'node:assert/strict';
import test from 'node:test';

import { savedSearchRows } from '../src/app/(app)/shared/utils/savedSearchRows';
import { toQuerySourceParams } from '../src/app/(app)/shared/utils/printableDirectoryQueryParams';

const facets = [{ facet: 'language', name: 'Language' }];
const shown = (params: Record<string, unknown>, title?: string) =>
  savedSearchRows(params, title, facets).map(({ label, value }) => [
    typeof label === 'string' ? label : label.name,
    value,
  ]);

test('a topic search reads as its topic, filter names and place', () => {
  assert.deepEqual(
    shown(
      {
        query: 'BD-1800',
        query_type: 'taxonomy',
        filters: { language: ['Spanish', 'Vietnamese'] },
        coords: '-122.44,47.25',
        location: 'Tacoma, Washington',
        distance: 10,
      },
      'Food',
    ),
    [
      ['topic', 'Food'],
      ['Language', 'Spanish, Vietnamese'],
      ['location', 'Tacoma, Washington'],
      ['distance', '10'],
    ],
  );
});

test('a code or a point shows only when no name stands for it', () => {
  assert.deepEqual(
    shown({ query: 'BD-1800', query_type: 'taxonomy' }, 'BD-1800'),
    [['taxonomy', 'BD-1800']],
  );
  assert.deepEqual(shown({ region: 'place:5370000', distance: 0 }), [
    ['region', 'place:5370000'],
  ]);
  assert.deepEqual(shown({ coords: '-122.4,47.2' }), [
    ['coords', '-122.4,47.2'],
  ]);
});

test('the title names the organization only when it names no other topic', () => {
  const organization_id = 'org-1';
  assert.deepEqual(
    shown({ query: 'Food Bank', organization_id }, 'Food Bank'),
    [
      ['query', 'Food Bank'],
      ['organization_id', 'Food Bank'],
    ],
  );
  assert.deepEqual(
    shown(
      { query: 'BD-1800', query_type: 'taxonomy', organization_id },
      'Food',
    ),
    [
      ['topic', 'Food'],
      ['organization_id', 'org-1'],
    ],
  );
  assert.deepEqual(shown({ organization_id }, 'Food Bank'), [
    ['organization_id', 'Food Bank'],
  ]);
});

test('a picked need reads as its name when no typed words took the title', () => {
  const needs = 'N-FOD-02';
  assert.deepEqual(shown({ needs }, 'Food Pantry'), [['needs', 'Food Pantry']]);
  assert.deepEqual(shown({ needs }), [['needs', needs]]);
  assert.deepEqual(shown({ query: 'rice', needs }, 'rice'), [
    ['query', 'rice'],
    ['needs', needs],
  ]);
  assert.deepEqual(shown({ organization_id: 'org-1', needs }, 'Food Bank'), [
    ['needs', needs],
    ['organization_id', 'Food Bank'],
  ]);
});

test('a filter shows every value, however long its list is', () => {
  assert.deepEqual(
    shown({ filters: { language: { 0: 'Spanish', 1: 'Thai' }, fees: [] } }),
    [['Language', 'Spanish, Thai']],
  );
});

test('showing a saved search leaves what is stored as it was', () => {
  const stored = toQuerySourceParams({
    query: 'rent',
    query_type: 'text',
    region: 'place:5370000',
    location: 'Tacoma, Washington',
    filters: { language: ['Spanish'] },
  });
  const before = structuredClone(stored);
  shown(stored as Record<string, unknown>, 'rent');
  assert.deepEqual(stored, before);
  assert.equal(stored.distance, 0);
});
