import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  nextV2Params,
  withKeptAnswers,
} from '../src/app/(app)/features/search/v2/v2-contract';
import {
  buildV2Url,
  validV2Value,
} from '../src/app/(app)/features/search/v2/v2-request';
import { crisisDeclineChanges } from '../src/app/(app)/features/search/v2/use-crisis';
import { PINS_FORWARD } from '../src/app/(app)/features/search/v2/v2-pins';
import { v2CallString } from '../src/app/(app)/features/search/v2/v2-seed';

test('the API request forwards crisis=declined and drops any other crisis value', () => {
  const sent = buildV2Url(
    'http://api',
    new URLSearchParams('query=help&crisis=declined'),
    'tenant',
  );
  assert.equal(
    new URLSearchParams(sent.split('?')[1]).get('crisis'),
    'declined',
  );
  const other = buildV2Url(
    'http://api',
    new URLSearchParams('query=help&crisis=yes'),
    'tenant',
  );
  assert.equal(new URLSearchParams(other.split('?')[1]).has('crisis'), false);
  assert.equal(validV2Value('crisis', 'declined', null), 'declined');
  assert.equal(validV2Value('crisis', 'U-1', null), null);
});

test('the map pins request carries crisis too, so pins and list share one membership', () => {
  assert.ok(PINS_FORWARD.includes('crisis'));
});

test('declining the crisis writes crisis=declined, marks the emergency question asked, and leaves urgency alone', () => {
  const changes = crisisDeclineChanges(['q1'], 'emergency');
  assert.deepStrictEqual(changes, {
    asked: ['q1', 'emergency'],
    crisis: 'declined',
  });
  assert.equal('urgency' in changes, false);
});

test('declining after "Yes, someone is in danger" clears urgency U-0, so the API drops the crisis pins', () => {
  assert.deepStrictEqual(
    crisisDeclineChanges(['emergency'], 'emergency', 'U-0'),
    {
      asked: ['emergency'],
      crisis: 'declined',
      urgency: null,
    },
  );
});

test('declining keeps a real urgency answer', () => {
  const changes = crisisDeclineChanges([], 'emergency', 'U-2');
  assert.equal('urgency' in changes, false);
});

test('new query text clears the crisis answer; the same text keeps it', () => {
  const current = new URLSearchParams(
    'query=help&crisis=declined&asked=emergency',
  );
  assert.equal(
    nextV2Params(current, { query: 'help me with rent' }).has('crisis'),
    false,
  );
  assert.equal(
    nextV2Params(current, { query: 'help', location: 'Yakima' }).get('crisis'),
    'declined',
  );
});

test('withKeptAnswers keeps crisis for the same query text', () => {
  const current = new URLSearchParams('query=help&crisis=declined&location=A');
  const url = withKeptAnswers('/en/search?query=help&location=B', current);
  assert.equal(
    new URLSearchParams(url.split('?')[1]).get('crisis'),
    'declined',
  );
});

test('the call string changes when crisis=declined is added, so the list refetches', () => {
  const before = v2CallString(new URLSearchParams('query=help&location=A'));
  const after = v2CallString(
    new URLSearchParams('query=help&location=A&crisis=declined'),
  );
  assert.notEqual(after, before);
  assert.match(after, /crisis=declined/);
});
