import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isCoveredByActionButtons } from '../src/app/(app)/features/search/utils/compact-card';

test('phone, website and address text are covered when the card has that value', () => {
  const full = {
    phone: '2065550100',
    website: 'https://a.org',
    address: '1 A St',
  };
  for (const id of ['phone', 'website', 'address']) {
    assert.equal(isCoveredByActionButtons(id, full), true);
  }
});

test('a card with no phone keeps its phone line; other parts stay', () => {
  const noPhone = { phone: '', website: 'https://a.org', address: '1 A St' };
  assert.equal(isCoveredByActionButtons('phone', noPhone), false);
  assert.equal(isCoveredByActionButtons('hours', noPhone), false);
});

test('a card with no address keeps the address line (it says unavailable)', () => {
  assert.equal(
    isCoveredByActionButtons('address', { phone: '1', address: '' }),
    false,
  );
});
