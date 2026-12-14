import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isHiddenOnCompactCard } from '../src/app/(app)/features/search/utils/compact-card';

test('a compact card hides the phone and website lines; the buttons carry them', () => {
  for (const id of ['phone', 'website']) {
    assert.equal(isHiddenOnCompactCard(id), true);
  }
});

test('a compact card keeps the address the tenant layout asks for', () => {
  assert.equal(isHiddenOnCompactCard('address'), false);
});

test('a virtual service shows no address line; the Virtual button says it', () => {
  assert.equal(isHiddenOnCompactCard('address', { virtual: true }), true);
});

test('a compact card keeps its name, badges, description and the rest', () => {
  for (const id of ['resourceName', 'badges', 'description', 'actionButtons']) {
    assert.equal(isHiddenOnCompactCard(id), false);
  }
});
