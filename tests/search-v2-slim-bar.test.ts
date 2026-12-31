import assert from 'node:assert/strict';
import { test } from 'node:test';

import { shortTitleOf } from '../src/app/(app)/features/search/v2/need-tier1-names';

test('a beside-results question has short wording', () => {
  assert.equal(
    shortTitleOf({ id: 'broaden:N-HOU' }, false, 'en')?.fallback,
    'Anything else?',
  );
  assert.equal(
    shortTitleOf({ id: 'urgency' }, true, 'en')?.fallback,
    'How soon?',
  );
  assert.equal(shortTitleOf({ id: 'area:N-FOD' }, false, 'en')?.area, 'food');
});

test('an area question keeps its full stem in a language without short names', () => {
  assert.equal(shortTitleOf({ id: 'area:N-FOD' }, false, 'vi'), undefined);
});
