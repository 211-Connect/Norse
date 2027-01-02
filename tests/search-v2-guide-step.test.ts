import assert from 'node:assert/strict';
import { test } from 'node:test';

import { guideStepOf } from '../src/app/(app)/features/search/v2/guide-rules';

const answered = {
  loaded: true,
  isPending: false,
  awaitsNewPlace: false,
  crisisShown: false,
  showLocation: false,
  hasQuestion: false,
  nothingFits: false,
};

const cases: [string, Partial<typeof answered>, string][] = [
  ['nothing left to ask', {}, 'finished'],
  ['no answer yet', { loaded: false }, 'loading'],
  ['a new search runs', { isPending: true }, 'loading'],
  ['the old place was taken away', { awaitsNewPlace: true }, 'loading'],
  ['the place is asked', { showLocation: true }, 'location'],
  [
    'the place is asked before the answer',
    { loaded: false, showLocation: true },
    'location',
  ],
  ['a question is asked', { hasQuestion: true }, 'question'],
  [
    'the place comes before the question',
    { showLocation: true, hasQuestion: true },
    'location',
  ],
  ['nothing fits', { nothingFits: true }, 'nothing-fits'],
  [
    'nothing fits before the answer',
    { loaded: false, nothingFits: true },
    'nothing-fits',
  ],
  [
    'a crisis view ends the place step',
    { crisisShown: true, showLocation: true },
    'finished',
  ],
  [
    'a crisis view ends the question',
    { crisisShown: true, hasQuestion: true },
    'finished',
  ],
  [
    'a crisis view ends the guide even when nothing fits',
    { crisisShown: true, nothingFits: true },
    'finished',
  ],
  [
    'a crisis view waits for the running search',
    { crisisShown: true, isPending: true, hasQuestion: true },
    'question',
  ],
];

for (const [name, facts, step] of cases) {
  test(`guide step: ${name}`, () => {
    assert.equal(guideStepOf({ ...answered, ...facts }), step);
  });
}
