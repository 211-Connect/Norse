import assert from 'node:assert/strict';
import { test } from 'node:test';

import { resourcesToPrintableDirectory } from '../src/app/(app)/shared/utils/printable-directory-transformers';
import type { Resource } from '../src/types/resource';

const printedAddress = (resource: Partial<Resource>) =>
  resourcesToPrintableDirectory([resource as Resource], 'en', 'List').items[0]
    .address;

test('a printed resource with no rank-1 physical address keeps its plain address', () => {
  assert.equal(
    printedAddress({
      address: '12 Main St, Duluth, MN 55802',
      addresses: [{ rank: 2, type: 'physical', address_1: '9 Other Rd' }],
    } as Partial<Resource>),
    '12 Main St, Duluth, MN 55802',
  );
});

test('a plain address that only says null prints as empty', () => {
  assert.equal(printedAddress({ address: 'null', addresses: null }), '');
});

test('a printed resource with no address at all prints an empty one', () => {
  assert.equal(printedAddress({ address: null, addresses: null }), '');
});
