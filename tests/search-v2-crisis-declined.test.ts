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

test('the API request forwards the crisis answers, an old declined as no, and drops any other crisis value', () => {
  const sent = buildV2Url(
    'http://api',
    new URLSearchParams('query=help&crisis=declined'),
    'tenant',
  );
  assert.equal(new URLSearchParams(sent.split('?')[1]).get('crisis'), 'no');
  const other = buildV2Url(
    'http://api',
    new URLSearchParams('query=help&crisis=maybe'),
    'tenant',
  );
  assert.equal(new URLSearchParams(other.split('?')[1]).has('crisis'), false);
  for (const value of ['yes', 'no', 'unanswered', 'declined']) {
    assert.equal(validV2Value('crisis', value, null), value);
  }
  assert.equal(validV2Value('crisis', 'U-1', null), null);
});

test('the map pins request carries crisis too, so pins and list share one membership', () => {
  assert.ok(PINS_FORWARD.includes('crisis'));
});

test('declining the crisis writes crisis=no and leaves urgency alone', () => {
  const changes = crisisDeclineChanges(null);
  assert.deepStrictEqual(changes, { crisis: 'no' });
  assert.equal('urgency' in changes, false);
});

test('declining after "Yes, someone is in danger" clears urgency U-0, so the API drops the crisis pins', () => {
  assert.deepStrictEqual(crisisDeclineChanges('U-0'), {
    crisis: 'no',
    urgency: null,
  });
});

test('declining keeps a real urgency answer', () => {
  assert.equal('urgency' in crisisDeclineChanges('U-2'), false);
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
