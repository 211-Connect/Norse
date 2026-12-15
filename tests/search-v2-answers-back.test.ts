import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answersOf,
  backParams,
  clearAnswersParams,
  dropNeedFromTrail,
  type TrailEntry,
  type V2Question,
} from '../src/app/(app)/features/search/v2/v2-contract';

const entry = (
  params: string,
  answers?: { value: string; label: string }[],
  query = 'q',
): TrailEntry => ({ query, params, ...(answers && { answers }) });

const food = { value: 'BD-1', label: 'Money for food' };
const rent = { value: 'BH-3', label: 'Help paying rent' };

const at = (params: string) => new URLSearchParams(params);

test('back restores the answers before the last question and keeps the search', () => {
  const trail = [
    entry('query=q&distance=10', [food]),
    entry('query=q&needs=BD-1&distance=10', [rent]),
  ];
  const back = backParams(
    trail,
    'q',
    at('query=q&needs=BD-1,BH-3&distance=25&page=2&card=x'),
  );
  assert.equal(back?.params.toString(), 'query=q&distance=25&needs=BD-1');
  assert.deepEqual(back?.rest, [trail[0]]);
});

test('back has nowhere to go before the first answered question', () => {
  assert.equal(backParams([], 'q', at('query=q')), null);
  assert.equal(
    backParams([entry('query=other', [food], 'other')], 'q', at('query=q')),
    null,
  );
  assert.equal(
    backParams([entry('query=q')], 'q', at('query=q&asked=location')),
    null,
    'a location step is not a question to go back to',
  );
});

test('back is hidden on the first question when an older search left answers in the trail', () => {
  const trail = [entry('query=q', [food])];
  assert.equal(backParams(trail, 'q', at('query=q')), null);
  assert.equal(backParams(trail, 'q', at('query=q&distance=10')), null);
  assert.equal(backParams(trail, 'q', at('query=q&asked=location')), null);
  assert.notEqual(backParams(trail, 'q', at('query=q&needs=BD-1')), null);
});

test('back steps over a later entry that answered no question', () => {
  const trail = [entry('query=q', [food]), entry('query=q&needs=BD-1')];
  const back = backParams(trail, 'q', at('query=q&needs=BD-1&asked=location'));
  assert.equal(back?.params.toString(), 'query=q');
  assert.deepEqual(back?.rest, []);
});

test('back never reopens an answered crisis question', () => {
  const trail = [entry('query=q', [])];
  assert.equal(backParams(trail, 'q', at('query=q&crisis=yes')), null);
  assert.equal(
    backParams(trail, 'q', at('query=q&crisis=no&urgency=U-1')),
    null,
  );
});

test('clear answers drops every answer and keeps query, place and filters', () => {
  const next = clearAnswersParams(
    at(
      'query=q&coords=1,2&distance=10&filters=f&needs=BD-1&not_needed=BH-3&unanswered=a&passed_needs=b&asked=c&need_tab=N-FOD&urgency=U-1&crisis=no&page=3&card=x',
    ),
  );
  assert.equal(next.toString(), 'query=q&coords=1%2C2&distance=10&filters=f');
});

test('removing a need also removes its answer from the list', () => {
  const next = dropNeedFromTrail(
    [entry('query=q&needs=BD-1', [food, rent])],
    'BD-1',
  );
  assert.deepEqual(next[0].answers, [rent]);
});

const question = {
  id: 'needs:x',
  type: 'need',
  options: [
    { value: 'BD-1', label: 'Money for food', parameter: 'needs' },
    { value: 'BH-3', label: 'Help paying rent', parameter: 'needs' },
  ],
} as unknown as V2Question;

test('an answer is named by its picked options', () => {
  assert.deepEqual(answersOf(question, ['BD-1'], 'skip'), [food]);
  assert.deepEqual(answersOf(question, [], 'none'), [
    { value: '', label: 'None of these' },
  ]);
  assert.deepEqual(answersOf(question, [], 'skip'), []);
});
