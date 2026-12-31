import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shownPlaceOf } from '../src/app/(app)/shared/lib/shown-place';

const AREAS = [
  '29 Palms, California',
  '3 Forks, Montana',
  'Seattle, Washington 98101',
  'King County, Washington',
];

for (const area of AREAS) {
  test(`an area keeps its whole name: ${area}`, () => {
    assert.equal(
      shownPlaceOf(`${area}, United States`, { isArea: true }),
      area,
    );
  });
}

test('an address shows its street line', () => {
  assert.equal(
    shownPlaceOf('540 Cedar Street, Saint Paul, Minnesota 55155', {
      isArea: false,
    }),
    '540 Cedar Street',
  );
});

test('a town with no known outline keeps its whole name', () => {
  assert.equal(
    shownPlaceOf('Smalltown, Washington, USA', { isArea: false }),
    'Smalltown, Washington',
  );
});

test('no place stays no place', () => {
  assert.equal(shownPlaceOf('', { isArea: false }), '');
  assert.equal(shownPlaceOf(undefined, { isArea: false }), undefined);
});
