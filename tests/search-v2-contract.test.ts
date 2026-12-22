import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  answerChanges,
  pickedNeedChips,
  withoutNeed,
  pushTrail,
  cardWording,
  emergencyQuestionOf,
  groupByMatchedNeeds,
  isSoftEmergency,
  isWeakMatch,
  crisisPinsOf,
  crisisViewOf,
  emptyShowsCrisisLines,
  crisisAnswerOf,
  crisisWasLeft,
  orderCrisisResults,
  EMERGENCY_QUESTION_ID,
  isV2Body,
  noMatchQuestionOf,
  countTone,
  isNoneOption,
  OPTION_LIMIT,
  visibleOptions,
  NO_MATCH_ID,
  pinsToTop,
  otherChanges,
  followUpSafety,
  newTextIsCrisis,
  optionDescription,
  nextV2Params,
  withKeptAnswers,
  styleOf,
  styleOfQuestion,
  placementOf,
  canonicalType,
  ALSO_FIT_ONE,
  nextQuestionOf,
  refineQuestionOf,
  goesAboveResults,
  guideQuestionOf,
  GUIDE_LIMIT,
  GUIDE_PLACEMENTS,
  REFINE_PLACEMENTS,
  withEmergencyAnswers,
  type V2Placement,
  type V2Question,
  type V2Response,
} from '../src/app/(app)/features/search/v2/v2-contract';

const RENT = 'N-HOU-02';
const FOOD = 'N-FOD-01';

test('groupByMatchedNeeds: all, some and none, in the order the hits came', () => {
  const groups = groupByMatchedNeeds(
    [
      { matched_needs: [RENT, FOOD] },
      { matched_needs: [FOOD] },
      { matched_needs: [] },
      { matched_needs: [RENT] },
    ],
    [RENT, FOOD],
  );
  assert.deepStrictEqual(groups, ['all', 'some', 'none', 'some']);
});

test('groupByMatchedNeeds: a broad pick counts as matched by its narrower tag', () => {
  const picks = ['N-SAF-01', 'N-SAF-04', 'N-HOU-01', 'N-HOU'];
  assert.deepStrictEqual(
    groupByMatchedNeeds(
      [{ matched_needs: ['N-SAF-01', 'N-SAF-04', 'N-HOU-01'] }],
      picks,
    ),
    ['all'],
  );
});

test('groupByMatchedNeeds: a parent matched for a picked child covers it (F22)', () => {
  assert.deepStrictEqual(
    groupByMatchedNeeds(
      [{ matched_needs: ['N-HOU', 'N-FOD-01'] }],
      ['N-HOU-04', 'N-FOD-01'],
    ),
    ['all'],
  );
});

test('groupByMatchedNeeds: a sibling of a pick does not cover it', () => {
  assert.deepStrictEqual(
    groupByMatchedNeeds(
      [{ matched_needs: ['N-HOU-01', 'N-FOD-01'] }],
      ['N-HOU-04', 'N-FOD-01'],
    ),
    ['some'],
  );
});

test('groupByMatchedNeeds: one selected need gives only all or none', () => {
  assert.deepStrictEqual(
    groupByMatchedNeeds(
      [{ matched_needs: [RENT] }, { matched_needs: [] }],
      [RENT],
    ),
    ['all', 'none'],
  );
});

test('groupByMatchedNeeds: no selected needs, or no matched_needs on a hit, gives no group', () => {
  assert.deepStrictEqual(groupByMatchedNeeds([{ matched_needs: [] }, {}], []), [
    null,
    null,
  ]);
  assert.deepStrictEqual(
    groupByMatchedNeeds([{}, { matched_needs: [RENT] }], [RENT]),
    [null, 'all'],
  );
});

test('groupByMatchedNeeds: codes that were not selected, and repeats, do not count', () => {
  assert.deepStrictEqual(
    groupByMatchedNeeds(
      [{ matched_needs: ['N-MON-02', RENT, RENT] }],
      [RENT, FOOD],
    ),
    ['some'],
  );
});

test('nextV2Params: a new query text drops urgency, needs and passed_needs (Decision 51)', () => {
  const current = new URLSearchParams(
    `query=rent&needs=${RENT}&passed_needs=${FOOD}&urgency=U-1&location=Sampleton&page=2`,
  );
  const next = nextV2Params(current, { query: 'food' });
  assert.equal(next.get('query'), 'food');
  assert.equal(next.has('needs'), false);
  assert.equal(next.has('passed_needs'), false);
  assert.equal(next.has('urgency'), false);
  assert.equal(next.get('location'), 'Sampleton');
  assert.equal(next.has('page'), false);
});

test('nextV2Params: the same query text, or an answer, keeps the other answers', () => {
  const current = new URLSearchParams(`query=rent&needs=${RENT}&urgency=U-1`);
  const same = nextV2Params(current, { query: ' rent ', passed_needs: [FOOD] });
  assert.equal(same.get('needs'), RENT);
  assert.equal(same.get('urgency'), 'U-1');
  assert.equal(same.get('passed_needs'), FOOD);
  const answer = nextV2Params(current, { urgency: 'U-3' });
  assert.equal(answer.get('needs'), RENT);
  assert.equal(answer.get('urgency'), 'U-3');
});

test('nextV2Params: a new query that sets needs itself keeps those needs', () => {
  const current = new URLSearchParams(`query=rent&needs=${RENT}&urgency=U-1`);
  const next = nextV2Params(current, { query: 'food', needs: [FOOD] });
  assert.equal(next.get('needs'), FOOD);
  assert.equal(next.has('urgency'), false);
});

const question = (options: V2Question['options']): V2Question => ({
  id: 'q',
  type: 'find_need',
  importance: 'high',
  reason: 'unsure_needs',
  stem: 'Which fits?',
  options,
  multi_select: true,
  allow_other: false,
  none_of_these: true,
});

const NONE_YET = { needs: [], notNeeded: [], unanswered: [] };

test('answerChanges: each option writes its own parameter (Decision 55)', () => {
  const q = question([
    { label: 'Help paying rent', parameter: 'needs', value: RENT },
    { label: 'Food', parameter: 'needs', value: FOOD },
    { label: 'Not urgent', parameter: 'urgency', value: 'U-3' },
  ]);
  assert.deepStrictEqual(answerChanges(q, [RENT, 'U-3'], NONE_YET), {
    urgency: 'U-3',
    needs: [RENT],
    not_needed: [FOOD],
    passed_needs: null,
  });
});

test('answerChanges: a pre-selected guess applied untouched is sent as a pick', () => {
  const q = question([
    {
      label: 'Food stamps',
      parameter: 'needs',
      value: 'N-FOD-02',
      preselected: true,
    },
    { label: 'Money for food', parameter: 'needs', value: 'N-FOD-01' },
  ]);
  const picked = q.options.filter((o) => o.preselected).map((o) => o.value);
  assert.deepStrictEqual(answerChanges(q, picked, NONE_YET), {
    needs: ['N-FOD-02'],
    not_needed: ['N-FOD-01'],
    passed_needs: null,
  });
});

test('answerChanges: unticking a pre-selected guess sends it as not needed', () => {
  const q = question([
    {
      label: 'Food stamps',
      parameter: 'needs',
      value: 'N-FOD-02',
      preselected: true,
    },
    { label: 'Money for food', parameter: 'needs', value: 'N-FOD-01' },
  ]);
  assert.deepStrictEqual(answerChanges(q, [], NONE_YET), {
    not_needed: ['N-FOD-02'],
    unanswered: ['N-FOD-01'],
    passed_needs: null,
  });
});

test('answerChanges: a need option with urgency also sends urgency; an unpicked one does not', () => {
  const q = question([
    {
      label: 'A place to sleep tonight',
      parameter: 'needs',
      value: 'N-HOU-01',
      urgency: 'U-1',
    },
    { label: 'Rent help', parameter: 'needs', value: 'N-HOU-02' },
  ]);
  assert.deepStrictEqual(answerChanges(q, ['N-HOU-01'], NONE_YET), {
    needs: ['N-HOU-01'],
    not_needed: ['N-HOU-02'],
    passed_needs: null,
    urgency: 'U-1',
  });
  assert.equal('urgency' in answerChanges(q, ['N-HOU-02'], NONE_YET), false);
});

test('answerChanges: a not_needed option and an urgency skip', () => {
  const pass = question([
    { label: 'Not this', parameter: 'not_needed', value: 'N-MON-02' },
  ]);
  assert.deepStrictEqual(
    answerChanges(pass, ['N-MON-02'], { ...NONE_YET, needs: [RENT] }),
    { not_needed: ['N-MON-02'], passed_needs: null },
  );
  const time = question([
    { label: 'Today', parameter: 'urgency', value: 'U-1' },
    { label: 'Not urgent', parameter: 'urgency', value: 'U-3' },
  ]);
  assert.deepStrictEqual(answerChanges(time, [], NONE_YET), { urgency: 'U-X' });
});

test('answerChanges: the emergency popup answers write crisis and urgency (Lucas 2026-12-11)', () => {
  const q = withEmergencyAnswers({
    ...question([]),
    id: 'emergency',
    type: 'emergency',
    importance: 'critical',
  });
  assert.equal(answerChanges(q, ['U-0'], NONE_YET).crisis, 'yes');
  for (const code of ['U-1', 'U-2']) {
    const changes = answerChanges(q, [code], NONE_YET);
    assert.equal(changes.urgency, code);
    assert.equal(changes.crisis, 'no');
  }
});

test('withEmergencyAnswers: exactly three options; the engine values win when all three match', () => {
  const base = {
    ...question([]),
    id: 'emergency',
    type: 'emergency' as const,
    importance: 'critical' as const,
  };
  const mine = withEmergencyAnswers(base);
  assert.deepStrictEqual(
    mine.options.map((o) => [o.label, o.value, o.parameter]),
    [
      ['Yes, I am in danger', 'U-0', 'urgency'],
      ['No, I am safe, I need help today', 'U-1', 'urgency'],
      ['No, I am safe, I need help this week', 'U-2', 'urgency'],
    ],
  );
  const engine = (label: string, value: string) => ({
    label,
    parameter: 'urgency' as const,
    value,
    results_count: null,
  });
  const theirs = withEmergencyAnswers({
    ...base,
    options: [
      engine('A', 'U-2'),
      engine('B', 'U-0'),
      engine('C', 'U-1'),
      engine('D', 'U-3'),
    ],
  });
  assert.deepStrictEqual(
    theirs.options.map((o) => o.label),
    ['B', 'C', 'A'],
  );

  const old = withEmergencyAnswers({
    ...base,
    options: [engine('x', 'U-1'), engine('y', 'U-2')],
  });
  assert.equal(old.options[0].label, 'Yes, I am in danger');
});

test('emergencyQuestionOf reads the emergency only from the questions (Decision 54)', () => {
  const emergency = {
    ...question([]),
    id: 'emergency',
    type: 'emergency' as const,
    importance: 'critical' as const,
  };
  const response = {
    clarification: { rules_version: 'r', questions: [question([]), emergency] },
  } as unknown as V2Response;
  assert.equal(emergencyQuestionOf(response)?.importance, 'critical');

  const newType = { ...emergency, type: 'emergency' as const };
  assert.equal(canonicalType(newType.type), 'emergency');
  assert.equal(emergencyQuestionOf(undefined), undefined);
});

test('withoutNX: N-X is never sent in needs= (Decision 43: the route would answer 400)', async () => {
  const { withoutNX } =
    await import('../src/app/(app)/features/search/v2/v2-contract');
  assert.equal(withoutNX('N-HOU-02,N-X,N-FOD-01'), 'N-HOU-02,N-FOD-01');
  assert.equal(withoutNX('N-X'), null);
  assert.equal(withoutNX(null), null);
});

test('placementOf and styleOfQuestion: placement wins; style comes from placement only', () => {
  const q = {
    type: 'need' as const,
    placement: 'with_results' as const,
    importance: 'critical' as const,
  };
  assert.equal(placementOf(q), 'with_results');
  assert.equal(styleOfQuestion(q), 'subtle');
  assert.equal(placementOf({ type: 'emergency', placement: 'popup' }), 'popup');
  assert.equal(
    styleOfQuestion({ type: 'urgency', placement: 'before_results' }),
    'standard',
  );
});

test('placementOf and styleOfQuestion: legacy importance fallback', () => {
  const at = (
    type: V2Question['type'],
    importance: 'critical' | 'high' | 'medium' | 'low',
  ) => ({
    type,
    importance,
  });
  assert.equal(placementOf(at('find_need', 'critical')), 'popup');
  assert.equal(styleOfQuestion(at('find_need', 'critical')), 'standard');
  assert.equal(placementOf(at('find_need', 'high')), 'before_results');
  assert.equal(styleOfQuestion(at('find_need', 'high')), 'standard');
  assert.equal(placementOf(at('confirm_urgency', 'high')), 'before_results');
  for (const imp of ['medium', 'low'] as const) {
    assert.equal(placementOf(at('narrow', imp)), 'with_results');
    assert.equal(styleOfQuestion(at('narrow', imp)), 'subtle');
  }

  assert.equal(placementOf(at('emergency', 'high')), 'before_results');
  assert.equal(styleOfQuestion(at('emergency', 'high')), 'standard');
});

test('canonicalType: legacy names count as the new ones', () => {
  assert.equal(canonicalType('emergency'), 'emergency');
  assert.equal(canonicalType('urgency'), 'urgency');
  assert.equal(canonicalType('confirm_urgency'), 'urgency');
  assert.equal(canonicalType('need'), 'need');
  assert.equal(canonicalType('find_need'), 'need');
  assert.equal(canonicalType('narrow'), 'need');
});

test('styleOf: red for the emergency type, else the question style', () => {
  assert.equal(styleOf({ type: 'emergency', placement: 'popup' }), 'emergency');
  assert.equal(styleOf({ type: 'emergency', importance: 'low' }), 'emergency');
  assert.equal(
    styleOf({ type: 'need', placement: 'before_results' }),
    'standard',
  );
  assert.equal(
    styleOf({ type: 'urgency', placement: 'with_results' }),
    'subtle',
  );

  assert.equal(
    styleOf({
      type: 'need',
      placement: 'with_results',
      style: 'strong',
    } as never),
    'subtle',
  );
  assert.equal(styleOf({ type: 'find_need', importance: 'high' }), 'standard');
  assert.equal(styleOf({ type: 'narrow', importance: 'low' }), 'subtle');
});

test('isSoftEmergency: soft = placement before_results; the popup is the full red one', () => {
  const e = { type: 'emergency' as const };
  assert.equal(isSoftEmergency({ ...e, placement: 'popup' }), false);
  assert.equal(isSoftEmergency({ ...e, placement: 'before_results' }), true);
  assert.equal(isSoftEmergency({ ...e, importance: 'critical' }), false);
  assert.equal(isSoftEmergency({ ...e, importance: 'high' }), true);
  assert.equal(isSoftEmergency(undefined), false);
});

test('nextQuestionOf routes by placement', () => {
  const mk = (id: string, placement: V2Placement) =>
    ({ ...question([]), id, type: 'need', placement }) as V2Question;
  const response = {
    clarification: {
      rules_version: 'r',
      questions: [mk('a', 'before_results'), mk('b', 'with_results')],
    },
  } as unknown as V2Response;
  assert.equal(nextQuestionOf(response, GUIDE_PLACEMENTS)?.id, 'a');
  assert.equal(nextQuestionOf(response, REFINE_PLACEMENTS)?.id, 'b');
});

test('cardWording: the legacy one-need stem becomes the constant', () => {
  const q = {
    stem: 'Do any of these also fit?',
    multi_select: true,
    options: [{ label: 'a', parameter: 'needs' as const, value: 'a' }],
  };
  assert.equal(cardWording(q).text, ALSO_FIT_ONE);
  assert.equal(ALSO_FIT_ONE, 'Does this also fit?');

  assert.equal(cardWording({ ...q, stem: 'Fits too?' }).text, 'Fits too?');
});

test('cardWording: a one-need question is one tap, not "Pick all that fit"', () => {
  const opt = (value: string) => ({
    label: value,
    parameter: 'needs',
    value,
    results_count: null,
  });
  const none = {
    label: 'None',
    parameter: 'passed_needs',
    value: 'x',
    results_count: null,
  };
  assert.deepEqual(
    cardWording({
      stem: 'Do any of these also fit?',
      multi_select: true,
      options: [opt('N-SAF-04')],
    } as never),
    { text: 'Does this also fit?', multi: false },
  );
  assert.deepEqual(
    cardWording({
      stem: 'Which kind of help with Food & Water?',
      multi_select: true,
      options: [opt('N-FOD-01'), none],
    } as never),
    { text: 'Which kind of help with Food & Water?', multi: false },
  );
  assert.deepEqual(
    cardWording({
      stem: 'Do any of these also fit?',
      multi_select: true,
      options: [opt('a'), opt('b')],
    } as never),
    { text: 'Do any of these also fit?', multi: true },
  );
});

const noMatch: V2Question = {
  id: 'no_match',
  type: 'find_need',
  importance: 'high',
  reason: 'weak_match',
  stem: 'We could not find a good match. What do you need help with?',
  options: [
    { label: 'Food', parameter: 'needs', value: 'N-FOD' },
    { label: 'Housing', parameter: 'needs', value: 'N-HOU' },
    { label: 'Money', parameter: 'needs', value: 'N-MON' },
  ],
  multi_select: true,
  allow_other: true,
  none_of_these: true,
};

test('weak match: a Tier 1 pick writes needs and does not pass the other options', () => {
  const changes = answerChanges(noMatch, ['N-FOD'], {
    needs: [],
    notNeeded: [],
    unanswered: [],
  });
  assert.deepStrictEqual(changes, { needs: ['N-FOD'] });
  const url = nextV2Params(new URLSearchParams('query=zzqx'), changes);
  assert.equal(url.get('needs'), 'N-FOD');
  assert.equal(url.get('query'), 'zzqx');
  assert.equal(url.has('passed_needs'), false);
});

test('weak match: Other text joins the query and writes no needs and no `other`', () => {
  const state = { needs: [], notNeeded: [], unanswered: [] };
  const first = otherChanges(noMatch, 'zzqx', 'rent help', state);
  assert.equal(first.query, 'zzqx. rent help');
  assert.equal('other' in first, false);
  assert.deepStrictEqual(first.needs, []);
  assert.equal(
    otherChanges(noMatch, null, 'a ride to dialysis', state).query,
    'a ride to dialysis',
  );
  assert.equal(
    otherChanges(noMatch, 'first', 'second', state).query,
    'first. second',
  );
});

test('Other text keeps the needs; the crisis answer and urgency go (safety)', () => {
  const state = { needs: ['N-FOD'], notNeeded: ['N-HOU'], unanswered: [] };
  const changes = otherChanges(noMatch, 'zzqx', 'rent help', state);
  const next = nextV2Params(
    new URLSearchParams(
      'query=zzqx&needs=N-FOD&passed_needs=N-HOU&urgency=U-2&crisis=no',
    ),
    changes,
  );
  assert.equal(next.get('query'), 'zzqx. rent help');
  assert.equal(next.get('needs'), 'N-FOD');
  assert.equal(next.get('not_needed'), 'N-HOU');
  assert.equal(next.has('passed_needs'), false);
  assert.equal(next.has('urgency'), false);
  assert.equal(next.has('crisis'), false);
  assert.equal(next.has('other'), false);
  assert.equal(next.has('query_label'), false);
});

test('follow-up text on a shared link (foreign urgency) clears the popup answer so the popup asks again', () => {
  assert.deepStrictEqual(
    followUpSafety(
      { crisis: 'no', urgency: null, foreignUrgency: true },
      false,
    ),
    { crisis: null, urgency: null },
  );
});

test('follow-up text after a seen popup keeps the popup answer unless the new text is a crisis', () => {
  const seen = { crisis: 'no', urgency: 'U-X' };
  assert.deepStrictEqual(followUpSafety(seen, false), {
    crisis: 'no',
    urgency: 'U-X',
  });
  assert.deepStrictEqual(followUpSafety(seen, true), {
    crisis: null,
    urgency: null,
  });
  assert.deepStrictEqual(
    followUpSafety({ crisis: null, urgency: 'U-2' }, false),
    { crisis: null, urgency: 'U-2' },
  );
  assert.deepStrictEqual(
    followUpSafety({ crisis: null, urgency: null }, false),
    {
      crisis: null,
      urgency: null,
    },
  );
});

test('newTextIsCrisis: only a popup-level emergency on the new text alone counts; a failed check counts as crisis', async () => {
  const body = (questions: unknown[]) =>
    ({
      search: { hits: { hits: [] } },
      clarification: { questions },
    }) as unknown as V2Response;
  const calls: string[] = [];
  const answer = (b: V2Response) => async (call: string) => {
    calls.push(call);
    return b;
  };
  const popup = {
    id: 'emergency',
    type: 'emergency',
    placement: 'popup',
    options: [],
  };
  const soft = { ...popup, placement: 'with_results' };
  assert.equal(
    await newTextIsCrisis('he has a gun', answer(body([popup]))),
    true,
  );
  assert.equal(calls[0], 'query=he+has+a+gun');
  assert.equal(
    await newTextIsCrisis('I also dont have a car', answer(body([]))),
    false,
  );
  assert.equal(await newTextIsCrisis('help', answer(body([soft]))), false);
  assert.equal(
    await newTextIsCrisis('x', async () => {
      throw new Error('503');
    }),
    true,
  );
});

test('a kept popup answer survives the query change in the URL', () => {
  const changes = {
    ...otherChanges(
      undefined,
      'I dont want to be here anymore',
      'I also dont have a car',
      {
        needs: [],
        notNeeded: [],
        unanswered: [],
      },
    ),
    ...followUpSafety({ crisis: 'yes', urgency: null }, false),
  };
  const next = nextV2Params(
    new URLSearchParams('query=I+dont+want+to+be+here+anymore&crisis=yes'),
    changes,
  );
  assert.equal(
    next.get('query'),
    'I dont want to be here anymore. I also dont have a car',
  );
  assert.equal(next.get('crisis'), 'yes');
});

const emergencyQ: V2Question = {
  id: 'emergency',
  type: 'emergency',
  placement: 'popup',
  stem: 'Are you in danger right now?',
  options: [],
  multi_select: false,
  allow_other: true,
  none_of_these: false,
};
const urgencyQ: V2Question = {
  id: 'urgency_when',
  type: 'urgency',
  placement: 'before_results',
  stem: 'How soon?',
  options: [
    { label: 'Today', parameter: 'urgency', value: 'U-1' },
    { label: 'This week', parameter: 'urgency', value: 'U-2' },
  ],
  multi_select: false,
  allow_other: true,
  none_of_these: false,
};

test('Other text "he is hitting me" after a skipped emergency: the popup asks again', () => {
  const state = { needs: [], notNeeded: [], unanswered: [] };
  for (const q of [emergencyQ, noMatch, urgencyQ, undefined]) {
    const url = new URLSearchParams('query=rent&crisis=no&urgency=U-1');
    const changes = otherChanges(q, 'rent', 'he is hitting me', state);
    const next = nextV2Params(url, changes);
    assert.equal(next.get('query'), 'rent. he is hitting me');
    assert.equal(next.has('crisis'), false, `crisis dropped for ${q?.id}`);
    assert.equal(next.has('urgency'), false, `urgency dropped for ${q?.id}`);
    assert.equal(
      crisisViewOf(emergencyQ, next.get('urgency'), crisisAnswerOf(next)),
      'high',
    );
  }
});

test('Other text in the guide order: the extra comes last and wins', () => {
  const state = { needs: [], notNeeded: [], unanswered: [] };
  for (const q of [emergencyQ, urgencyQ, noMatch]) {
    const merged = {
      ...answerChanges(q, ['U-1'], state),
      ...otherChanges(q, 'rent', 'he is hitting me', state),
    };
    const next = nextV2Params(
      new URLSearchParams('query=rent&crisis=no&urgency=U-1'),
      merged,
    );
    assert.equal(next.has('urgency'), false, q.id);
    assert.equal(next.has('crisis'), false, q.id);
    assert.equal(crisisViewOf(emergencyQ, null, null), 'high');
  }
});

test('Other text on another question marks its open options unanswered', () => {
  const rent: V2Question = { ...noMatch, id: 'area_hou' };
  const changes = otherChanges(rent, 'rent', 'x', {
    needs: [],
    notNeeded: [],
    unanswered: [],
  });
  assert.equal(changes.query, 'rent. x');
  assert.deepStrictEqual(changes.unanswered, ['N-FOD', 'N-HOU', 'N-MON']);
});

test('isWeakMatch and noMatchQuestionOf read the response', () => {
  const base = {
    clarification: { rules_version: 'r', questions: [noMatch] },
  } as unknown as V2Response;
  assert.equal(isWeakMatch(base), false);
  assert.equal(isWeakMatch({ ...base, weak_match: true }), true);
  assert.equal(noMatchQuestionOf(base)?.id, 'no_match');
});

test('nextV2Params: a new query text also drops asked (Question 22.3)', () => {
  const current = new URLSearchParams(
    'query=rent&asked=U-1,start&location=Sampleton',
  );
  const next = nextV2Params(current, { query: 'food' });
  assert.equal(next.has('asked'), false);
  assert.equal(next.get('location'), 'Sampleton');
  const same = nextV2Params(current, { query: ' rent ' });
  assert.equal(same.get('asked'), 'U-1,start');
});

test('countTone: null and absent draw nothing, 0 is red', () => {
  assert.equal(countTone(null), 'none');
  assert.equal(countTone(undefined), 'none');
  assert.equal(countTone(0), 'zero');
  assert.equal(countTone(12), 'some');
});

test('visibleOptions: None of these comes only from the flag; a legacy question still drops a fake one', () => {
  const opt = (n: number) => ({ label: `Need ${n}`, value: `N-${n}` });
  const many = Array.from({ length: 9 }, (_, i) => opt(i));
  const fake = { label: 'None of these', value: 'none' };
  const withNone = [...many, fake];

  const legacy = visibleOptions({}, withNone, true);
  assert.equal(legacy.shown.length, 9);

  const fresh = visibleOptions({ placement: 'before_results' }, withNone, true);
  assert.equal(fresh.shown.length, 10);
  const first = visibleOptions({ placement: 'with_results' }, withNone, false);
  assert.equal(first.shown.length, OPTION_LIMIT);
  assert.equal(first.hidden, 10 - OPTION_LIMIT);
  assert.equal(
    visibleOptions({ placement: 'popup' }, many.slice(0, 3), false).hidden,
    0,
  );
  assert.equal(OPTION_LIMIT, 4);
  assert.ok(!isNoneOption({ label: 'Housing', value: 'N-HOU' }));
});

test('visibleOptions: the no-match question shows 3 need areas, the rest behind Show more', () => {
  const areas = Array.from({ length: 11 }, (_, i) => ({
    label: `Need ${i}`,
    value: `N-${i}`,
  }));
  const q = { id: NO_MATCH_ID, placement: 'before_results' as const };
  const first = visibleOptions(q, areas, false);
  assert.deepEqual(first.shown, areas.slice(0, 3));
  assert.equal(first.hidden, 8);
  assert.equal(visibleOptions(q, areas, true).shown.length, 11);
});

test('pinsToTop: a question box pins when about 85% of it has left the view', () => {
  assert.equal(pinsToTop({ top: 200, bottom: 400 }, 48), false);
  assert.equal(pinsToTop({ top: -100, bottom: 100 }, 48), false);
  assert.equal(pinsToTop({ top: -130, bottom: 70 }, 48), true);
  assert.equal(pinsToTop({ top: -300, bottom: -100 }, 48), true);
});

test('optionDescription gives the server text, and nothing for a missing or blank one', () => {
  assert.equal(
    optionDescription({
      description: " You don't have clean water to drink. ",
    }),
    "You don't have clean water to drink.",
  );
  assert.equal(optionDescription({}), undefined);
  assert.equal(optionDescription({ description: null }), undefined);
  assert.equal(optionDescription({ description: '   ' }), undefined);
});

const mkQ = (over: Partial<V2Question>): V2Question => ({
  id: 'emergency',
  type: 'emergency',
  stem: 'Are you in danger right now?',
  options: [],
  multi_select: false,
  allow_other: false,
  none_of_these: false,
  ...over,
});
const respOf = (...questions: V2Question[]) =>
  ({ clarification: { rules_version: 'r', questions } }) as V2Response;
const refineNeed = mkQ({
  id: 'area_hou',
  type: 'need',
  placement: 'with_results',
  options: [{ label: 'Rent', parameter: 'needs', value: 'N-HOU' }],
});

test('refineQuestionOf: soft emergency (new shape) shows with exactly U-0, U-1, U-2', () => {
  const soft = mkQ({ placement: 'before_results' });
  const q = refineQuestionOf(respOf(soft, refineNeed), null, null);
  assert.equal(q?.id, 'emergency');
  assert.deepStrictEqual(
    q?.options.map((o) => [o.parameter, o.value]),
    [
      ['urgency', 'U-0'],
      ['urgency', 'U-1'],
      ['urgency', 'U-2'],
    ],
  );
  assert.equal(refineQuestionOf(respOf(soft), '', null)?.id, 'emergency');
  assert.equal(refineQuestionOf(respOf(soft), 'U-X', null)?.id, 'emergency');
});

test('refineQuestionOf: soft emergency (legacy importance high) shows too', () => {
  const soft = mkQ({ importance: 'high' });
  assert.equal(refineQuestionOf(respOf(soft), null, null)?.options.length, 3);
});

test('refineQuestionOf: answered or popup gives the with_results question', () => {
  const soft = mkQ({ placement: 'before_results' });
  const r = respOf(soft, refineNeed);
  for (const crisis of ['yes', 'no', 'unanswered'] as const)
    assert.equal(refineQuestionOf(r, null, crisis)?.id, 'area_hou', crisis);
  for (const u of ['U-0', 'U-1', 'U-2', 'U-3', 'U-4'])
    assert.equal(refineQuestionOf(r, u, null)?.id, 'area_hou', u);
  const popup = respOf(mkQ({ placement: 'popup' }), refineNeed);
  assert.equal(refineQuestionOf(popup, null, null)?.id, 'area_hou');
  assert.equal(
    refineQuestionOf(respOf(mkQ({ importance: 'critical' })), null, null),
    undefined,
  );
  assert.equal(refineQuestionOf(undefined, null, null), undefined);
});

test('refineQuestionOf: a before_results need (follow-up text) shows in the results card first', () => {
  const trn = mkQ({
    id: 'area_trn',
    type: 'need',
    placement: 'before_results',
    options: [{ label: 'Rides', parameter: 'needs', value: 'N-TRN' }],
  });
  const popup = mkQ({ placement: 'popup' });
  assert.equal(
    refineQuestionOf(respOf(popup, refineNeed, trn), 'U-0', null)?.id,
    'area_trn',
  );
  assert.equal(
    refineQuestionOf(respOf(popup, refineNeed), 'U-0', null)?.id,
    'area_hou',
  );
  const legacyHigh = {
    ...trn,
    placement: undefined,
    importance: 'high' as const,
  };
  assert.equal(
    refineQuestionOf(respOf(legacyHigh), null, null)?.id,
    'area_trn',
  );
});

test('refineQuestionOf: a before_results urgency or emergency never shows as the results-card need', () => {
  const confirm = mkQ({
    id: 'urg',
    type: 'confirm_urgency',
    placement: 'before_results',
  });
  assert.equal(
    refineQuestionOf(respOf(confirm, refineNeed), null, null)?.id,
    'area_hou',
  );
  const soft = mkQ({ placement: 'before_results' });
  assert.equal(
    refineQuestionOf(respOf(soft, refineNeed), 'U-1', null)?.id,
    'area_hou',
  );
});

test('refineQuestionOf: each of its answers writes crisis (and urgency for the safe ones)', () => {
  const q = refineQuestionOf(
    respOf(mkQ({ placement: 'before_results' })),
    null,
    null,
  )!;
  const state = { needs: [], notNeeded: [], unanswered: [] };
  assert.deepStrictEqual(answerChanges(q, ['U-0'], state), { crisis: 'yes' });
  assert.deepStrictEqual(answerChanges(q, ['U-1'], state), {
    crisis: 'no',
    urgency: 'U-1',
  });
  assert.deepStrictEqual(answerChanges(q, ['U-2'], state), {
    crisis: 'no',
    urgency: 'U-2',
  });
});

const guideNeed = (id: string, over: Partial<V2Question> = {}) =>
  mkQ({
    id,
    type: 'need',
    placement: 'before_results',
    options: [{ label: id, parameter: 'needs', value: `N-${id}` }],
    ...over,
  });

test('guideQuestionOf: GUIDE_LIMIT is 3 and the first question comes', () => {
  assert.equal(GUIDE_LIMIT, 3);
  const r = respOf(guideNeed('a'), guideNeed('b'), guideNeed('c'));
  assert.equal(guideQuestionOf(r, 0)?.id, 'a');
  assert.equal(guideQuestionOf(r, 2)?.id, 'a');
});

const foodAndRent = JSON.parse(
  readFileSync(
    new URL('./fixtures/norse-api-food-and-rent-c3.json', import.meta.url),
    'utf8',
  ),
) as {
  first: V2Response['clarification'];
  after_urgency: V2Response['clarification'];
};

test("B5 'food and rent' (Norse-API reply): the /find guide asks urgency, then the food question", () => {
  const first = { clarification: foodAndRent.first } as V2Response;
  const afterUrgency = {
    clarification: foodAndRent.after_urgency,
  } as V2Response;
  assert.equal(guideQuestionOf(first, 0)?.id, 'urgency_ask');
  assert.equal(guideQuestionOf(afterUrgency, 1)?.id, 'area:N-FOD');
});

test('guideQuestionOf: at the limit only emergency and no_match remain', () => {
  const r = respOf(guideNeed('d'), guideNeed('no_match'));
  assert.equal(guideQuestionOf(r, 2)?.id, 'd');
  assert.equal(guideQuestionOf(r, 3)?.id, 'no_match');
  assert.equal(guideQuestionOf(respOf(guideNeed('d')), 3), undefined);
  const withEmergency = respOf(
    guideNeed('d'),
    mkQ({ placement: 'popup' }),
    guideNeed('no_match'),
  );
  assert.equal(guideQuestionOf(withEmergency, 3)?.id, 'emergency');
});

test('guideQuestionOf: legacy shape (importance, no placement)', () => {
  const legacy = respOf(
    mkQ({ importance: 'critical' }),
    mkQ({ id: 'narrow:1', type: 'narrow', importance: 'high' }),
    mkQ({ id: 'late', type: 'find_need', importance: 'low' }),
  );
  assert.equal(guideQuestionOf(legacy, 0)?.id, 'emergency');
  assert.equal(
    guideQuestionOf(respOf(...legacy.clarification.questions.slice(1)), 0)?.id,
    'narrow:1',
  );
});

test('nextQuestionOf never filters by an asked list (the API hides answered questions)', () => {
  const r = respOf(mkQ({ id: 'narrow:1', type: 'narrow', importance: 'low' }));
  assert.equal(nextQuestionOf(r, REFINE_PLACEMENTS)?.id, 'narrow:1');
});

test('isV2Body: a 200 with no hits or no question list is a failed call', () => {
  const search = { hits: { hits: [] } };
  assert.equal(isV2Body({ search, clarification: { questions: [] } }), true);
  for (const bad of [
    null,
    '',
    {},
    { search },
    { clarification: { questions: [] } },
  ])
    assert.equal(isV2Body(bad), false);
});

const crisisQ = (placement: 'popup' | 'before_results') => ({
  id: 'emergency',
  type: 'emergency' as const,
  placement,
});

test('crisisViewOf: every question, urgency and asked combination', () => {
  const cases: [string, 'popup' | 'before_results' | undefined][] = [
    ['none', undefined],
    ['popup', 'popup'],
    ['before_results', 'before_results'],
  ];
  const expected: Record<string, Record<string, string>> = {
    none: {
      fresh: 'none',
      'U-0': 'high',
      'U-1': 'none',
      'U-2': 'none',
      'U-X': 'none',
    },
    popup: {
      fresh: 'high',
      'U-0': 'high',
      'U-1': 'none',
      'U-2': 'none',
      'U-X': 'high',
    },
    before_results: {
      fresh: 'medium',
      'U-0': 'high',
      'U-1': 'none',
      'U-2': 'none',
      'U-X': 'medium',
    },
  };
  for (const [name, placement] of cases) {
    const q = placement ? crisisQ(placement) : undefined;
    for (const [label, urgency] of [
      ['fresh', null],
      ['U-0', 'U-0'],
      ['U-1', 'U-1'],
      ['U-2', 'U-2'],
      ['U-X', 'U-X'],
    ] as const) {
      const url = new URLSearchParams(urgency ? { urgency } : {});
      assert.equal(
        crisisViewOf(q, urgency, crisisAnswerOf(url)),
        expected[name][label],
        `${name} ${label} not asked`,
      );
      url.set('crisis', 'no');
      assert.equal(
        crisisViewOf(q, urgency, crisisAnswerOf(url)),
        'none',
        `${name} ${label} declined`,
      );
    }
  }
});

test('crisisViewOf: stale data only delays the medium prompt, never the high view', () => {
  assert.equal(
    crisisViewOf(crisisQ('before_results'), null, null, true),
    'none',
  );
  assert.equal(
    crisisViewOf(crisisQ('before_results'), null, null, false),
    'medium',
  );
  assert.equal(crisisViewOf(crisisQ('popup'), null, null, true), 'high');
  assert.equal(crisisViewOf(crisisQ('popup'), null, 'yes', true), 'high');
  assert.equal(crisisViewOf(undefined, null, 'yes', true), 'high');
});

test('crisisViewOf: a legacy critical question is high', () => {
  const legacy = { id: 'emergency', type: 'emergency' as const };
  assert.equal(
    crisisViewOf({ ...legacy, importance: 'critical' }, null, null),
    'high',
  );
  assert.equal(
    crisisViewOf({ ...legacy, importance: 'high' }, null, null),
    'medium',
  );
});

test('crisisPinsOf: reads crisis_pin from the Norse-API #408 hits', () => {
  const hits = [
    { _id: 'p1', crisis_pin: true as const, _source: { name: 'Lifeline' } },
    { _id: 'n1', _source: { name: 'Pantry' } },
  ];
  assert.deepEqual(crisisPinsOf(hits), ['p1']);
});

test('crisisPinsOf: a folded follower does not end the leading crisis_pin run', () => {
  const hits = [
    { _id: 'a', crisis_pin: true as const },
    { _id: 'a2', folded: true as const },
    { _id: 'b', crisis_pin: true as const },
    { _id: 'c' },
  ];
  assert.deepEqual(crisisPinsOf(hits), ['a', 'b']);
});

test('crisisPinsOf: a tenant-pinned service is not a crisis pin', () => {
  assert.deepEqual(
    crisisPinsOf([{ _id: 't1', _source: { pinned: true } }]),
    [],
  );
});

test('crisisPinsOf: the leading crisis_pin run, at most 3', () => {
  const hit = (id: string, pin?: boolean) =>
    pin ? { _id: id, crisis_pin: true as const } : { _id: id };
  assert.deepEqual(crisisPinsOf([hit('a', true), hit('b', true), hit('c')]), [
    'a',
    'b',
  ]);
  assert.deepEqual(
    crisisPinsOf([
      hit('a', true),
      hit('b', true),
      hit('c', true),
      hit('d', true),
    ]),
    ['a', 'b', 'c'],
  );
  assert.deepEqual(crisisPinsOf([hit('a'), hit('b', true)]), []);
  assert.deepEqual(crisisPinsOf([hit('a', true), hit('b'), hit('c', true)]), [
    'a',
  ]);
  assert.deepEqual(crisisPinsOf([]), []);
});

test('crisisWasLeft: after "Not in a crisis" on any emergency question', () => {
  assert.equal(crisisWasLeft(crisisQ('popup'), 'no'), true);
  assert.equal(crisisWasLeft(crisisQ('popup'), 'unanswered'), true);
  assert.equal(crisisWasLeft(crisisQ('popup'), 'yes'), false);
  assert.equal(crisisWasLeft(crisisQ('popup'), null), false);
  assert.equal(crisisWasLeft(crisisQ('before_results'), 'no'), true);
  assert.equal(crisisWasLeft(crisisQ('before_results'), null), false);
  assert.equal(crisisWasLeft(undefined, 'no'), false);
});

test('orderCrisisResults: high keeps them first, left and none keep every card in order', () => {
  const rows = ['a', 'x', 'b', 'y'].map((_id) => ({ _id }));
  const ids = (mode: 'high' | 'left' | 'none') =>
    orderCrisisResults(rows, ['a', 'b'], mode).map((r) => r._id);
  assert.deepEqual(ids('high'), ['a', 'b', 'x', 'y']);
  assert.deepEqual(ids('left'), ['a', 'x', 'b', 'y']);
  assert.deepEqual(ids('none'), ['a', 'x', 'b', 'y']);
  assert.deepEqual(
    orderCrisisResults(rows, [], 'left').map((r) => r._id),
    ['a', 'x', 'b', 'y'],
  );
});

test('the not-in-a-crisis id is the emergency question id', () => {
  assert.equal(EMERGENCY_QUESTION_ID, 'emergency');
});

test('pickedNeedChips: keeps need order and drops codes without a label', () => {
  const labels = new Map([
    ['b', 'Food'],
    ['a', 'Rent'],
  ]);
  assert.deepEqual(pickedNeedChips(['a', 'x', 'b'], labels), [
    { code: 'a', label: 'Rent' },
    { code: 'b', label: 'Food' },
  ]);
  assert.deepEqual(pickedNeedChips([], labels), []);
});

test('withoutNeed: removes one code and keeps the rest', () => {
  assert.deepEqual(withoutNeed(['a', 'b', 'c'], 'b'), { needs: ['a', 'c'] });
  assert.deepEqual(withoutNeed(['a'], 'a'), { needs: [] });
});

test('pushTrail: appends an entry', () => {
  const e1 = { query: 'q', params: 'query=q' };
  const e2 = { query: 'q', params: 'query=q&asked=x' };
  assert.deepEqual(pushTrail([e1], e2), [e1, e2]);
});

test('withKeptAnswers: a new place for the same query text keeps the answers', () => {
  const current = new URLSearchParams(
    `query=housing&needs=${RENT}&passed_needs=${FOOD}&asked=q1&urgency=U-1&location=Seattle`,
  );
  const url = withKeptAnswers(
    '/en/search?query=housing&query_type=text&location=Yakima',
    current,
  );
  const next = new URLSearchParams(url.split('?')[1]);
  assert.equal(next.get('location'), 'Yakima');
  assert.equal(next.get('needs'), RENT);
  assert.equal(next.get('passed_needs'), FOOD);
  assert.equal(next.get('asked'), 'q1');
  assert.equal(next.get('urgency'), 'U-1');
});

test('withKeptAnswers: new query text, or no current query, keeps nothing', () => {
  const current = new URLSearchParams(`query=housing&needs=${RENT}`);
  const other = '/en/search?query=food&location=Yakima';
  assert.equal(withKeptAnswers(other, current), other);
  const fresh = '/en/search?query=housing';
  assert.equal(withKeptAnswers(fresh, new URLSearchParams()), fresh);
  assert.equal(withKeptAnswers(fresh, null), fresh);
});

test('F2: an empty list under the crisis prompt shows the crisis lines, not "No results found"', () => {
  assert.equal(emptyShowsCrisisLines('medium', 0, false), true);
  assert.equal(emptyShowsCrisisLines('medium', 3, false), false);
  assert.equal(emptyShowsCrisisLines('none', 0, false), false);
  assert.equal(emptyShowsCrisisLines('high', 0, false), false);
  assert.equal(emptyShowsCrisisLines('medium', 0, true), false);
});

const crisisReplies = JSON.parse(
  readFileSync(
    new URL('./fixtures/norse-api-crisis-placement-c3.json', import.meta.url),
    'utf8',
  ),
) as Record<'soft' | 'soft_declined' | 'strong', V2Response['clarification']>;

const replyOf = (k: keyof typeof crisisReplies) =>
  ({ clarification: crisisReplies[k] }) as V2Response;

const needsAbove = (k: keyof typeof crisisReplies, inCrisis: boolean) =>
  crisisReplies[k].questions
    .filter((q) => q.type === 'need' && goesAboveResults(q, inCrisis))
    .map((q) => q.id);

test("crisis (Norse-API reply): soft danger + 'food and rent' keeps the food question beside the results", () => {
  assert.equal(guideQuestionOf(replyOf('soft'), 0), undefined);
  assert.deepEqual(needsAbove('soft', true), []);
  assert.deepEqual(needsAbove('soft', false), []);
});

test("crisis (Norse-API reply): after 'I'm okay' the food question comes before the results", () => {
  assert.equal(guideQuestionOf(replyOf('soft_declined'), 0)?.id, 'area:N-FOD');
  assert.deepEqual(needsAbove('soft_declined', false), ['area:N-FOD']);
});

test('crisis (Norse-API reply): strong danger keeps every need question beside the results', () => {
  assert.deepEqual(needsAbove('strong', true), []);
  assert.deepEqual(needsAbove('strong', false), []);
});

const optionsNamed = (...specs: [string, boolean?, boolean?][]) =>
  specs.map(([value, secondary, preselected]) => ({
    label: value,
    value,
    secondary,
    preselected,
  }));
const areaQ = { id: 'area:N-REL', placement: 'with_results' } as const;

test('visibleOptions: secondary options hide behind Show more and are counted', () => {
  const options = optionsNamed(['a'], ['b'], ['c', true], ['d', true]);
  const folded = visibleOptions(areaQ, options, false);
  assert.deepEqual(
    folded.shown.map((o) => o.value),
    ['a', 'b'],
  );
  assert.equal(folded.hidden, 2);
  assert.equal(visibleOptions(areaQ, options, true).shown.length, 4);
});

test('visibleOptions: a pre-ticked secondary option still shows', () => {
  const options = optionsNamed(['a'], ['b', true, true], ['c', true]);
  const folded = visibleOptions(areaQ, options, false);
  assert.deepEqual(
    folded.shown.map((o) => o.value),
    ['a', 'b'],
  );
  assert.equal(folded.hidden, 1);
});

test('visibleOptions: with no secondary flag the first 4 show, as before', () => {
  const options = optionsNamed(['a'], ['b'], ['c'], ['d'], ['e']);
  const folded = visibleOptions(areaQ, options, false);
  assert.equal(folded.shown.length, 4);
  assert.equal(folded.hidden, 1);
});

test('the 5-choice danger question shows three answers in both bands (d2612-a87c)', () => {
  const five = ['U-0', 'U-1', 'U-2', 'U-3', 'U-4'].map((value) => ({
    label: value,
    parameter: 'urgency' as const,
    value,
    results_count: null,
  }));
  for (const [importance, placement] of [
    ['critical', 'popup'],
    ['high', 'with_results'],
  ] as const) {
    const q = {
      ...question([]),
      id: 'emergency',
      type: 'emergency' as const,
      importance,
      placement,
      options: five,
    };
    const response = {
      clarification: { rules_version: 'r', questions: [q] },
    } as unknown as V2Response;
    const shown = [
      withEmergencyAnswers(q),
      ...(placement === 'with_results'
        ? [
            refineQuestionOf(response, null, null),
            refineQuestionOf(response, null, 'unanswered'),
          ]
        : []),
    ];
    for (const s of shown) {
      assert.deepStrictEqual(
        s?.options.map((o) => o.value),
        ['U-0', 'U-1', 'U-2'],
      );
    }
  }
});

test('the search guide shows three answers for a 5-choice danger question (d2612-a87c)', () => {
  const danger = (values: string[]) =>
    respOf({
      ...question([]),
      id: 'emergency',
      type: 'emergency' as const,
      importance: 'critical',
      placement: 'popup' as const,
      options: values.map((value) => ({
        label: value,
        parameter: 'urgency' as const,
        value,
        results_count: null,
      })),
    });
  const valuesOf = (values: string[]) =>
    guideQuestionOf(danger(values), 0)?.options.map((o) => o.value);
  assert.deepStrictEqual(valuesOf(['U-0', 'U-1', 'U-2', 'U-3', 'U-4']), [
    'U-0',
    'U-1',
    'U-2',
  ]);
  assert.deepStrictEqual(valuesOf([]), []);
});
