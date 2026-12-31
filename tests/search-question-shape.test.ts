import assert from 'node:assert/strict';
import { test } from 'node:test';

import { questionShapeOf } from '../src/app/(app)/features/search/v2/v2-contract';

const atRest = {
  pinned: false,
  collapsed: false,
  beside: false,
  opened: false,
  wide: true,
};

const CASES = [
  ['above the results', {}, 'open'],
  ['beside the results', { beside: true }, 'strip'],
  ['beside, after a tap', { beside: true, opened: true }, 'open'],
  ['pinned after a scroll', { pinned: true, collapsed: true }, 'bar'],
  ['pinned, after a tap', { pinned: true }, 'open'],
  [
    'pinned on a phone',
    { pinned: true, collapsed: true, beside: true, wide: false },
    'bar',
  ],
  ['closed by hand on a phone', { collapsed: true, wide: false }, 'folded'],
  [
    'closed by hand before the width is known',
    { collapsed: true, wide: undefined },
    'folded',
  ],
  ['closed by hand on a computer', { collapsed: true }, 'open'],
  [
    'beside and opened, closed by hand on a phone',
    { beside: true, opened: true, collapsed: true, wide: false },
    'folded',
  ],
  [
    'beside and not opened wins over an old fold',
    { beside: true, collapsed: true, wide: false },
    'strip',
  ],
] as const;

for (const [name, changes, shape] of CASES) {
  test(`${name}: ${shape}`, () => {
    assert.equal(questionShapeOf({ ...atRest, ...changes }), shape);
  });
}
