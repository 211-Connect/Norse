import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  isBroadening,
  refineQuestionOf,
  type V2Response,
} from '../src/app/(app)/features/search/v2/v2-contract';

const response = {
  clarification: {
    questions: [
      { id: 'urgency_ask', type: 'urgency', placement: 'before_results' },
      { id: 'area:N-FOD', type: 'need', placement: 'before_results' },
    ],
  },
} as unknown as V2Response;

const shown = (skipped?: string) =>
  refineQuestionOf(response, null, null, skipped)?.id;

test('the question skipped to the results stays the sidebar question', () => {
  assert.equal(shown(), 'area:N-FOD');
  assert.equal(shown('urgency_ask'), 'urgency_ask');
});

test('a skipped question the API no longer asks gives way', () => {
  assert.equal(shown('area:N-HOU'), 'area:N-FOD');
});

test('only a broadening question is compact', () => {
  assert.equal(isBroadening({ id: 'broaden:N-HOU-02' }), true);
  assert.equal(isBroadening({ id: 'area:N-FOD' }), false);
});
