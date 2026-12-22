import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { shortTitleOf } from '../src/app/(app)/features/search/v2/need-tier1-names';
import {
  answerChanges,
  canonicalType,
  crisisOnlyOf,
  crisisViewOf,
  emergencyQuestionOf,
  goesAboveResults,
  guideQuestionOf,
  isTier1ListQuestion,
  otherChanges,
  refineQuestionOf,
  styleOf,
  v2BodyOf,
  type V2Response,
  visibleOptions,
} from '../src/app/(app)/features/search/v2/v2-contract';

const answer = JSON.parse(
  readFileSync(
    new URL(
      './fixtures/api-switch-day/switch-day-answer.questions.json',
      import.meta.url,
    ),
    'utf8',
  ),
);

type ApiQuestion = {
  kind: string;
  about: { code: string; name: string } | null;
  level: number;
  stem: string;
  options: Record<string, unknown>[];
};

const OLD_TYPE: Record<string, string> = {
  emergency: 'emergency',
  urgency_ask: 'urgency',
  urgency_confirm: 'urgency',
};

const areaOptions = ['N-FOD', 'N-HOU', 'N-MON', 'N-HLT', 'N-LEG'].map(
  (value) => ({ label: value, parameter: 'needs', value, results_count: 3 }),
);
const urgencyOptions = ['U-1', 'U-2', 'U-3', 'U-4'].map((value) => ({
  label: value,
  parameter: 'urgency',
  value,
  results_count: null,
}));

const pairs = (answer.questions as ApiQuestion[]).map((question) => {
  const [oldKind, placement] = question.stem.split(' ');
  const options =
    (OLD_TYPE[oldKind] ?? 'need') === 'need' ? areaOptions : urgencyOptions;
  const { level: _level, ...shown } = { ...question, options };
  const weak = oldKind === 'no_match';
  const intent = {
    ...answer.intent,
    urgency: {
      ...answer.intent.urgency,
      state: oldKind === 'urgency_confirm' ? 'use' : 'ask',
    },
  };
  return {
    name: `${oldKind} ${question.about?.code ?? '-'} ${placement}`,
    oldKind,
    before: v2BodyOf({
      intent,
      weak_match: weak,
      rules_version: 'r1',
      model_version: 'm1',
      search: { hits: { total: 0, hits: [] } },
      clarification: {
        rules_version: 'r1',
        questions: [
          {
            ...shown,
            kind: oldKind,
            about: question.about?.code ?? '',
            type: OLD_TYPE[oldKind] ?? 'need',
            placement,
          },
        ],
      },
    })!,
    after: v2BodyOf({
      ...answer,
      intent,
      questions: [{ ...question, options }],
      notices: weak ? [{ code: 'weak_match', text: 'x' }] : [],
    })!,
  };
});

const marks = { needs: ['N-MON'], notNeeded: [], unanswered: ['N-LEG'] };

const screenOf = (body: V2Response) => {
  const [q] = body.clarification.questions;
  const refined = refineQuestionOf(body, null, null);
  return {
    type: canonicalType(q.type),
    style: styleOf(q),
    above: goesAboveResults(q, false),
    aboveInCrisis: goesAboveResults(q, true),
    crisis: crisisViewOf(emergencyQuestionOf(body), null, null),
    crisisOnly: Boolean(crisisOnlyOf(body)),
    guide: [0, 3].map((answered) => guideQuestionOf(body, answered)?.stem),
    refine: refined && [refined.stem, refined.options],
    listsAreas: isTier1ListQuestion(q),
    options: visibleOptions(q, q.options, false),
    title: shortTitleOf(q, canonicalType(q.type) === 'urgency', 'en'),
    pick: answerChanges(q, [q.options[0].value], marks),
    skip: answerChanges(q, [], marks),
    none: answerChanges(q, [], marks, 'none'),
    other: otherChanges(q, 'food', 'rent', marks),
  };
};

test('the API fixture holds every old kind with each placement it can have', () => {
  assert.equal(new Set(pairs.map((pair) => pair.name)).size, 14);
});

for (const { name, oldKind, before, after } of pairs) {
  test(`${name}: the new question gives the same screen as the old one`, () => {
    assert.deepEqual(screenOf(after), screenOf(before));
    const [old] = before.clarification.questions;
    const [now] = after.clarification.questions;
    const key = oldKind === 'spread' ? { kind: 'start', id: 'start' } : {};
    assert.deepEqual(now, { ...old, ...key });
  });
}

const DANGER = 0;
const SOFT_DANGER = 1;
const URGENCY = 2;
const START_FIRST = 4;
const AREA_FIRST = 10;
const AREA_LATER = 11;
const BROADEN = 12;

const readOne = (index: number, over: Record<string, unknown> = {}) =>
  v2BodyOf({
    ...answer,
    notices: [],
    questions: [{ ...answer.questions[index], ...over }],
  })!;

const placeOf = (index: number, inCrisis = false) =>
  goesAboveResults(readOne(index).clarification.questions[0], inCrisis)
    ? 'before the results'
    : 'beside the results';

const crisisOf = (index: number) =>
  crisisViewOf(emergencyQuestionOf(readOne(index)), null, null);

test('emergency level 1 is the red card, level 3 the Yes/No line', () => {
  assert.equal(crisisOf(DANGER), 'high');
  assert.equal(crisisOf(SOFT_DANGER), 'medium');
  assert.equal(placeOf(SOFT_DANGER), 'before the results');
});

test('narrow level 2 goes before the results', () => {
  assert.equal(placeOf(START_FIRST), 'before the results');
  assert.equal(placeOf(AREA_FIRST), 'before the results');
});

test('narrow level 3, urgency and broaden go beside the results', () => {
  for (const index of [AREA_LATER, URGENCY, BROADEN]) {
    assert.equal(placeOf(index), 'beside the results');
  }
});

test('during a danger sign no other question goes before the results', () => {
  for (const index of [START_FIRST, AREA_FIRST, AREA_LATER, URGENCY, BROADEN]) {
    assert.equal(placeOf(index, true), 'beside the results');
  }
});

test('the reader ignores a type and a placement in the new answer', () => {
  assert.deepEqual(
    readOne(AREA_LATER, { type: 'emergency', placement: 'popup' }),
    readOne(AREA_LATER),
  );
});

test('level alone decides the place, for every kind and an unknown level', () => {
  const places = { 2: 'before the results', 3: 'beside the results' };
  for (const kind of ['urgency', 'narrow', 'broaden', 'added_later']) {
    for (const [level, place] of Object.entries(places)) {
      const [question] = readOne(START_FIRST, {
        kind,
        level: Number(level),
      }).clarification.questions;
      assert.equal(
        goesAboveResults(question, false) ? places[2] : places[3],
        place,
      );
    }
  }
  const [unknown] = readOne(START_FIRST, { level: 9 }).clarification.questions;
  assert.equal(unknown.placement, 'with_results');
});

test('an unknown kind is a need question; with hotlines it is the safety question', () => {
  const [plain, safety] = v2BodyOf({
    ...answer,
    questions: [
      { ...answer.questions[4], kind: 'added_later' },
      {
        ...answer.questions[4],
        kind: 'added_later',
        level: 1,
        hotlines: [{ label: '988', number: '988' }],
      },
    ],
  })!.clarification.questions;
  assert.equal(canonicalType(plain.type), 'need');
  assert.equal(styleOf(safety), 'emergency');
  assert.equal(safety.placement, 'popup');
});

test('an answer without a questions list is not a v2 answer', () => {
  const { questions: _questions, ...rest } = answer;
  assert.equal(v2BodyOf(rest), null);
});
