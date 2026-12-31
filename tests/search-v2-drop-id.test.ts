import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  guessedAreaOf,
  isTier1ListQuestion,
  v2BodyOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import {
  shortTitleOf,
  withShortAreaName,
} from '../src/app/(app)/features/search/v2/need-tier1-names';

const apiQuestion = (kind: string, about: string) => ({
  kind,
  about,
  type: 'need',
  placement: 'with_results',
  stem: 'Which help?',
  options: [],
});

const apiQuestions = [
  apiQuestion('emergency', ''),
  apiQuestion('urgency_ask', ''),
  apiQuestion('urgency_confirm', ''),
  apiQuestion('start', ''),
  apiQuestion('spread', ''),
  apiQuestion('no_match', ''),
  apiQuestion('area', 'N-FOD'),
  apiQuestion('broaden', 'N-HOU'),
  apiQuestion('broaden', ''),
];

const body = (questions: unknown[]) => ({
  search: { hits: { total: 0, hits: [] } },
  clarification: { questions },
});

const read = (questions: unknown[]) =>
  v2BodyOf(body(questions))!.clarification.questions;

test('questions from the new API (no id) get a key from kind and about', () => {
  assert.deepEqual(
    read(apiQuestions).map((q) => q.id),
    [
      'emergency',
      'urgency_ask',
      'urgency_confirm',
      'start',
      'spread',
      'no_match',
      'area:N-FOD',
      'broaden:N-HOU',
      'broaden',
    ],
  );
});

test('an old answer with ids and no kind keeps its ids', () => {
  const old = [{ id: 'broaden:N-HOU-02', type: 'find_need' }];
  assert.equal(read(old)[0].id, 'broaden:N-HOU-02');
});

test('keys are unique across the fixture', () => {
  const keys = read(apiQuestions).map((q) => q.id);
  assert.equal(new Set(keys).size, keys.length);
});

test('the guessed area comes from kind area and about', () => {
  const [area, broaden, start] = [
    read([apiQuestion('area', 'N-FOD')])[0],
    read([apiQuestion('broaden', 'N-HOU')])[0],
    read([apiQuestion('start', '')])[0],
  ];
  assert.equal(guessedAreaOf(area), 'N-FOD');
  assert.equal(guessedAreaOf(broaden), undefined);
  assert.equal(guessedAreaOf(start), undefined);
  assert.equal(guessedAreaOf({ id: 'area:N-MHS' }), 'N-MHS');
});

test('tier-1 list questions are found by kind', () => {
  const got = read(apiQuestions).filter(isTier1ListQuestion);
  assert.deepEqual(
    got.map((q) => q.kind),
    ['start', 'spread', 'no_match'],
  );
});

test('short names read about, a Tier 1 code', () => {
  const [broaden, area] = read([
    apiQuestion('broaden', 'N-HOU'),
    apiQuestion('area', 'N-FOD'),
  ]);
  assert.equal(shortTitleOf(broaden, false, 'en')?.fallback, 'Anything else?');
  assert.equal(shortTitleOf(area, false, 'en')?.area, 'food');
  assert.equal(
    withShortAreaName(
      { ...area, text: 'Which Food & Nutrition help?' },
      () => 'Food & Nutrition',
      'en',
    ),
    'Which Food help?',
  );
});
