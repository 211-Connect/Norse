import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  namesContaining,
  suggestionsForTyped,
} from '../src/app/(app)/shared/components/search/need-suggestions';

const rows = [
  { value: 'WIC', query: 'NL-6500.9500', queryType: 'taxonomy' },
  { value: 'Wic', query: '', organizationId: 'org-1' },
  { value: 'wic', query: 'wic', queryType: 'text' },
  { value: 'WIC offices', query: 'WIC offices', queryType: 'text' },
];

test('an exact name keeps the taxonomy and organization rows, drops the plain-text repeat', () => {
  assert.deepEqual(suggestionsForTyped(rows, ' WIC '), [
    rows[0],
    rows[1],
    rows[3],
  ]);
});

test('an empty box suggests nothing', () => {
  assert.deepEqual(suggestionsForTyped(rows, '  '), []);
});

test('a long text keeps only the names that contain all of it, case ignored', () => {
  assert.deepEqual(namesContaining(rows, ' wic OFFICES '), [rows[3]]);
  assert.deepEqual(namesContaining(rows, 'where are the wic offices'), []);
});
