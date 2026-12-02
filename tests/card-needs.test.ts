import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  chipsOf,
  matchedNeedsOf,
  VISIBLE_NEEDS,
} from '../src/app/(app)/features/search/v2/card-needs';

const tax = [
  { code: 'N-FOD-01', name: 'Getting Enough Food' },
  { code: 'N-HOU-02', name: 'Housing' },
  { code: 'nmhs-02', name: 'nmhs-02' },
  { code: 'N-MHS-02', name: 'N-MHS-02' },
];

test('matched needs come first, each need once, code-like names dropped', () => {
  const chips = chipsOf(tax, [{ code: 'N-HOU-02', label: 'Housing' }]);
  assert.deepEqual(
    chips.map((c) => [c.code, c.matched]),
    [
      ['N-HOU-02', true],
      ['N-FOD-01', false],
    ],
  );
});

test('no matched needs keeps taxonomy order', () => {
  assert.deepEqual(
    chipsOf(tax, undefined).map((c) => c.name),
    ['Getting Enough Food', 'Housing'],
  );
  assert.equal(VISIBLE_NEEDS, 3);
});

test('matchedNeedsOf uses taxonomy name, then question label, never the code', () => {
  const label = (c: string) => (c === 'N-LEG-05' ? 'Legal help' : c);
  const out = matchedNeedsOf(
    ['N-FOD-01', 'N-LEG-05', 'N-XXX-99', 'N-HOU-02'],
    ['N-FOD-01', 'N-LEG-05', 'N-XXX-99'],
    tax,
    label,
  );
  assert.deepEqual(out, [
    { code: 'N-FOD-01', label: 'Getting Enough Food' },
    { code: 'N-LEG-05', label: 'Legal help' },
  ]);
});
