import assert from 'node:assert/strict';
import test from 'node:test';

import { closedContactOf } from '../src/app/(app)/features/search/utils/closed-contact';

test('a crisis card shows one way to make contact while closed', () => {
  const line = { phone: '988', website: 'https://988lifeline.org' };
  assert.equal(closedContactOf(line, true), 'phone');
  assert.equal(closedContactOf({ ...line, phone: null }, true), 'website');
  assert.equal(closedContactOf({ phone: null, website: null }, true), null);
});

test('any other card keeps its contacts under More info', () => {
  assert.equal(closedContactOf({ phone: '988' }, false), null);
});
