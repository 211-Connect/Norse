import assert from 'node:assert/strict';
import test from 'node:test';

import { addressLineSaysVirtual } from '../src/app/(app)/features/search/utils/virtual';

test('the address line says Virtual only for a virtual service with no address', () => {
  assert.equal(addressLineSaysVirtual({ virtual: true }, true), true);
  assert.equal(
    addressLineSaysVirtual({ virtual: true, address: '1 Main St' }, true),
    false,
  );
  assert.equal(addressLineSaysVirtual({ virtual: true }, false), false);
  assert.equal(addressLineSaysVirtual({ virtual: null }, true), false);
});
