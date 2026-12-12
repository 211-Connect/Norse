import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withShortAreaName } from '@/app/(app)/features/search/v2/need-tier1-names';

const label = (code: string) =>
  ({ 'N-MHS': 'Mental Health & Addiction', 'N-HOU': 'Housing' })[code];

test('an area question uses the short tier-1 name', () => {
  assert.equal(
    withShortAreaName(
      {
        id: 'area:N-MHS',
        text: 'What kind of help with Mental Health & Addiction?',
      },
      label,
    ),
    'What kind of help with Mental Health?',
  );
});

test('other questions and unknown names stay as they are', () => {
  const text = 'Is anyone in danger right now?';
  assert.equal(withShortAreaName({ id: 'emergency', text }, label), text);
  assert.equal(
    withShortAreaName({ id: 'area:N-MHS', text: 'Anything else?' }, label),
    'Anything else?',
  );
  assert.equal(
    withShortAreaName(
      { id: 'area:N-MHS', text: 'Help with X?' },
      () => undefined,
    ),
    'Help with X?',
  );
});
