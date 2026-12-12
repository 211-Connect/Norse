import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answerChanges,
  pickedNeedChips,
  withoutNeed,
  pushTrail,
  popTrail,
  cardWording,
  emergencyQuestionOf,
  groupByMatchedNeeds,
  isSoftEmergency,
  isWeakMatch,
  crisisPinsOf,
  crisisViewOf,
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

test('answerChanges: each option writes its own parameter (Decision 55)', () => {
  const q = question([
    { label: 'Help paying rent', parameter: 'needs', value: RENT },
    { label: 'Food', parameter: 'needs', value: FOOD },
    { label: 'Not urgent', parameter: 'urgency', value: 'U-3' },
  ]);
  const changes = answerChanges(q, [RENT, 'U-3'], {
    needs: [],
    passedNeeds: [],
  });
  assert.deepStrictEqual(changes, {
    urgency: 'U-3',
    needs: [RENT],
    passed_needs: [FOOD],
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
  assert.deepStrictEqual(
    answerChanges(q, picked, { needs: [], passedNeeds: [] }),
    { needs: ['N-FOD-02'], passed_needs: ['N-FOD-01'] },
  );
});

test('answerChanges: unticking a pre-selected guess sends it as passed', () => {
  const q = question([
    {
      label: 'Food stamps',
      parameter: 'needs',
      value: 'N-FOD-02',
      preselected: true,
    },
    { label: 'Money for food', parameter: 'needs', value: 'N-FOD-01' },
  ]);
  assert.deepStrictEqual(answerChanges(q, [], { needs: [], passedNeeds: [] }), {
    needs: [],
    passed_needs: ['N-FOD-02', 'N-FOD-01'],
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
  const state = { needs: [], passedNeeds: [] };
  assert.deepStrictEqual(answerChanges(q, ['N-HOU-01'], state), {
    needs: ['N-HOU-01'],
    passed_needs: ['N-HOU-02'],
    urgency: 'U-1',
  });
  assert.equal('urgency' in answerChanges(q, ['N-HOU-02'], state), false);
});

test('answerChanges: a passed_needs option and an urgency skip', () => {
  const pass = question([
    { label: 'Not this', parameter: 'passed_needs', value: 'N-MON-02' },
  ]);
  assert.deepStrictEqual(
    answerChanges(pass, ['N-MON-02'], { needs: [RENT], passedNeeds: [] }),
    {
      passed_needs: ['N-MON-02'],
    },
  );
  const time = question([
    { label: 'Today', parameter: 'urgency', value: 'U-1' },
    { label: 'Not urgent', parameter: 'urgency', value: 'U-3' },
  ]);
  assert.deepStrictEqual(
    answerChanges(time, [], { needs: [], passedNeeds: [] }),
    {
      urgency: 'U-X',
    },
  );
});

test('answerChanges: the emergency popup answers write U-0, U-1 and U-2 (Lucas 2026-11-18)', () => {
  const q = withEmergencyAnswers({
    ...question([]),
    id: 'emergency',
    type: 'emergency',
    importance: 'critical',
  });
  for (const code of ['U-0', 'U-1', 'U-2']) {
    assert.equal(
      answerChanges(q, [code], { needs: [], passedNeeds: [] }).urgency,
      code,
    );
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
  assert.equal(nextQuestionOf(response, [], GUIDE_PLACEMENTS)?.id, 'a');
  assert.equal(nextQuestionOf(response, [], REFINE_PLACEMENTS)?.id, 'b');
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
    passedNeeds: [],
  });
  assert.deepStrictEqual(changes, { needs: ['N-FOD'] });
  const url = nextV2Params(new URLSearchParams('query=zzqx'), changes);
  assert.equal(url.get('needs'), 'N-FOD');
  assert.equal(url.get('query'), 'zzqx');
  assert.equal(url.has('passed_needs'), false);
});

test('weak match: Other text joins the query and writes no needs and no `other`', () => {
  const state = { needs: [], passedNeeds: [] };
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

test('Other text keeps the needs; asked and urgency go (safety)', () => {
  const state = { needs: ['N-FOD'], passedNeeds: ['N-HOU'] };
  const changes = otherChanges(noMatch, 'zzqx', 'rent help', state);
  const next = nextV2Params(
    new URLSearchParams(
      'query=zzqx&needs=N-FOD&passed_needs=N-HOU&urgency=U-2&asked=no_match',
    ),
    changes,
  );
  assert.equal(next.get('query'), 'zzqx. rent help');
  assert.equal(next.get('needs'), 'N-FOD');
  assert.equal(next.get('passed_needs'), 'N-HOU');
  assert.equal(next.has('urgency'), false);
  assert.equal(next.has('asked'), false);
  assert.equal(next.has('other'), false);
  assert.equal(next.has('query_label'), false);
});

test('follow-up text on a shared link (foreign urgency) clears the popup answer so the popup asks again', () => {
  assert.deepStrictEqual(
    followUpSafety(
      {
        emergencyId: 'emergency',
        asked: ['emergency'],
        urgency: null,
        foreignUrgency: true,
      },
      false,
    ),
    { asked: null, urgency: null },
  );
});

test('follow-up text after a seen popup keeps the popup answer unless the new text is a crisis', () => {
  const seen = {
    emergencyId: 'emergency',
    asked: ['emergency', 'area:N-MHS'],
    urgency: 'U-X',
  };
  assert.deepStrictEqual(followUpSafety(seen, false), {
    asked: ['emergency'],
    urgency: 'U-X',
  });
  assert.deepStrictEqual(followUpSafety(seen, true), {
    asked: null,
    urgency: null,
  });
  assert.deepStrictEqual(
    followUpSafety(
      { emergencyId: 'emergency', asked: [], urgency: 'U-2' },
      false,
    ),
    { asked: ['emergency'], urgency: 'U-2' },
  );
  assert.deepStrictEqual(
    followUpSafety(
      { emergencyId: 'emergency', asked: [], urgency: null },
      false,
    ),
    { asked: null, urgency: null },
  );
  assert.deepStrictEqual(
    followUpSafety(
      { emergencyId: undefined, asked: ['area:N-MHS'], urgency: 'U-2' },
      false,
    ),
    { asked: ['emergency'], urgency: 'U-2' },
  );
  assert.deepStrictEqual(
    followUpSafety(
      { emergencyId: undefined, asked: ['area:N-MHS'], urgency: null },
      false,
    ),
    { asked: null, urgency: null },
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
        passedNeeds: [],
      },
    ),
    ...followUpSafety(
      { emergencyId: 'emergency', asked: ['emergency'], urgency: 'U-0' },
      false,
    ),
  };
  const next = nextV2Params(
    new URLSearchParams(
      'query=I+dont+want+to+be+here+anymore&urgency=U-0&asked=emergency',
    ),
    changes,
  );
  assert.equal(
    next.get('query'),
    'I dont want to be here anymore. I also dont have a car',
  );
  assert.equal(next.get('urgency'), 'U-0');
  assert.equal(next.get('asked'), 'emergency');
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
  const state = { needs: [], passedNeeds: [] };
  for (const q of [emergencyQ, noMatch, urgencyQ, undefined]) {
    const url = new URLSearchParams(
      'query=rent&asked=emergency,no_match,urgency_when&urgency=U-1',
    );
    const changes = otherChanges(q, 'rent', 'he is hitting me', state);
    const next = nextV2Params(url, changes);
    assert.equal(next.get('query'), 'rent. he is hitting me');
    assert.equal(next.has('asked'), false, `asked dropped for ${q?.id}`);
    assert.equal(next.has('urgency'), false, `urgency dropped for ${q?.id}`);
    assert.equal(
      crisisViewOf(
        emergencyQ,
        next.get('urgency'),
        (next.get('asked') ?? '').split(',').filter(Boolean),
      ),
      'high',
    );
  }
});

test('Other text in the guide order: the extra comes last and wins', () => {
  const state = { needs: [], passedNeeds: [] };
  for (const q of [emergencyQ, urgencyQ, noMatch]) {
    const merged = {
      asked: ['emergency', q.id],
      ...answerChanges(q, ['U-1'], state),
      ...otherChanges(q, 'rent', 'he is hitting me', state),
    };
    const next = nextV2Params(
      new URLSearchParams('query=rent&asked=emergency&urgency=U-1'),
      merged,
    );
    assert.equal(next.has('urgency'), false, q.id);
    assert.equal(next.has('asked'), false, q.id);
    assert.equal(crisisViewOf(emergencyQ, null, []), 'high');
  }
});

test('Other text on another question still answers like a Skip', () => {
  const rent: V2Question = { ...noMatch, id: 'area_hou' };
  const changes = otherChanges(rent, 'rent', 'x', {
    needs: [],
    passedNeeds: [],
  });
  assert.equal(changes.query, 'rent. x');
  assert.deepStrictEqual(changes.passed_needs, ['N-FOD', 'N-HOU', 'N-MON']);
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

test('pinsToTop: a question box pins only once it has scrolled past', () => {
  assert.equal(pinsToTop({ bottom: 400 }, 48), false);
  assert.equal(pinsToTop({ bottom: 48 }, 48), false);
  assert.equal(pinsToTop({ bottom: 40 }, 48), true);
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
  const q = refineQuestionOf(respOf(soft, refineNeed), [], null);
  assert.equal(q?.id, 'emergency');
  assert.deepStrictEqual(
    q?.options.map((o) => [o.parameter, o.value]),
    [
      ['urgency', 'U-0'],
      ['urgency', 'U-1'],
      ['urgency', 'U-2'],
    ],
  );
  assert.equal(refineQuestionOf(respOf(soft), [], '')?.id, 'emergency');
  assert.equal(refineQuestionOf(respOf(soft), [], 'U-X')?.id, 'emergency');
});

test('refineQuestionOf: soft emergency (legacy importance high) shows too', () => {
  const soft = mkQ({ importance: 'high' });
  assert.equal(refineQuestionOf(respOf(soft), [], null)?.options.length, 3);
});

test('refineQuestionOf: skipped, answered or popup gives the with_results question', () => {
  const soft = mkQ({ placement: 'before_results' });
  const r = respOf(soft, refineNeed);
  assert.equal(refineQuestionOf(r, ['emergency'], null)?.id, 'area_hou');
  for (const u of ['U-0', 'U-1', 'U-2', 'U-3', 'U-4'])
    assert.equal(refineQuestionOf(r, [], u)?.id, 'area_hou', u);
  const popup = respOf(mkQ({ placement: 'popup' }), refineNeed);
  assert.equal(refineQuestionOf(popup, [], null)?.id, 'area_hou');
  assert.equal(
    refineQuestionOf(respOf(mkQ({ importance: 'critical' })), [], null),
    undefined,
  );
  assert.equal(refineQuestionOf(undefined, [], null), undefined);
});

test('refineQuestionOf: an unanswered before_results need (follow-up text) shows in the results card first', () => {
  const trn = mkQ({
    id: 'area_trn',
    type: 'need',
    placement: 'before_results',
    options: [{ label: 'Rides', parameter: 'needs', value: 'N-TRN' }],
  });
  const popup = mkQ({ placement: 'popup' });
  assert.equal(
    refineQuestionOf(respOf(popup, refineNeed, trn), [], 'U-0')?.id,
    'area_trn',
  );
  assert.equal(
    refineQuestionOf(respOf(popup, refineNeed, trn), ['area_trn'], 'U-0')?.id,
    'area_hou',
  );
  const legacyHigh = {
    ...trn,
    placement: undefined,
    importance: 'high' as const,
  };
  assert.equal(refineQuestionOf(respOf(legacyHigh), [], null)?.id, 'area_trn');
});

test('refineQuestionOf: a before_results urgency or emergency never shows as the results-card need', () => {
  const confirm = mkQ({
    id: 'urg',
    type: 'confirm_urgency',
    placement: 'before_results',
  });
  assert.equal(
    refineQuestionOf(respOf(confirm, refineNeed), [], null)?.id,
    'area_hou',
  );
  const soft = mkQ({ placement: 'before_results' });
  assert.equal(
    refineQuestionOf(respOf(soft, refineNeed), [], 'U-1')?.id,
    'area_hou',
  );
});

test('refineQuestionOf: each of its answers writes U-0, U-1 or U-2', () => {
  const q = refineQuestionOf(
    respOf(mkQ({ placement: 'before_results' })),
    [],
    null,
  )!;
  for (const v of ['U-0', 'U-1', 'U-2']) {
    const changes = answerChanges(q, [v], { needs: [], passedNeeds: [] });
    assert.equal(changes.urgency, v);
  }
});

const guideNeed = (id: string, over: Partial<V2Question> = {}) =>
  mkQ({
    id,
    type: 'need',
    placement: 'before_results',
    options: [{ label: id, parameter: 'needs', value: `N-${id}` }],
    ...over,
  });

test('guideQuestionOf: GUIDE_LIMIT is 3 and the first unasked question comes', () => {
  assert.equal(GUIDE_LIMIT, 3);
  const r = respOf(guideNeed('a'), guideNeed('b'), guideNeed('c'));
  assert.equal(guideQuestionOf(r, [], [])?.id, 'a');
  assert.equal(guideQuestionOf(r, ['a'], ['a'])?.id, 'b');
});

test('guideQuestionOf: at the limit only emergency and no_match remain', () => {
  const r = respOf(guideNeed('d'), guideNeed('no_match'));
  assert.equal(guideQuestionOf(r, ['a', 'b'], ['a', 'b'])?.id, 'd');
  assert.equal(
    guideQuestionOf(r, ['a', 'b', 'c'], ['a', 'b', 'c'])?.id,
    'no_match',
  );
  assert.equal(
    guideQuestionOf(respOf(guideNeed('d')), ['a', 'b', 'c'], ['a', 'b', 'c']),
    undefined,
  );
  const withEmergency = respOf(
    guideNeed('d'),
    mkQ({ placement: 'popup' }),
    guideNeed('no_match'),
  );
  assert.equal(
    guideQuestionOf(withEmergency, ['a', 'b', 'c'], ['a', 'b', 'c'])?.id,
    'emergency',
  );
});

test('guideQuestionOf: the location marker and the emergency id count toward the limit', () => {
  const r = respOf(guideNeed('d'));
  assert.equal(guideQuestionOf(r, ['emergency', 'location'], [])?.id, 'd');
  assert.equal(
    guideQuestionOf(r, ['emergency', 'location', 'a'], []),
    undefined,
  );

  assert.equal(guideQuestionOf(r, ['a', 'a', 'a'], [])?.id, 'd');
});

test('guideQuestionOf: any asked id is skipped, no_match too', () => {
  const r = respOf(guideNeed('a'), guideNeed('no_match'), guideNeed('b'));
  assert.equal(guideQuestionOf(r, ['a'], ['a'])?.id, 'no_match');
  assert.equal(
    guideQuestionOf(r, ['a', 'no_match'], ['a', 'no_match'])?.id,
    'b',
  );
});

test('guideQuestionOf: the emergency question is skipped only by askedForNext', () => {
  const popup = mkQ({ placement: 'popup' });
  const r = respOf(popup, guideNeed('a'));

  assert.equal(guideQuestionOf(r, ['emergency'], [])?.id, 'emergency');
  assert.equal(guideQuestionOf(r, ['emergency'], ['emergency'])?.id, 'a');
});

test('guideQuestionOf: legacy shape (importance, no placement)', () => {
  const legacy = respOf(
    mkQ({ importance: 'critical' }),
    mkQ({ id: 'narrow:1', type: 'narrow', importance: 'high' }),
    mkQ({ id: 'late', type: 'find_need', importance: 'low' }),
  );
  assert.equal(guideQuestionOf(legacy, [], [])?.id, 'emergency');
  assert.equal(
    guideQuestionOf(legacy, ['emergency'], ['emergency'])?.id,
    'narrow:1',
  );
  assert.equal(
    guideQuestionOf(
      legacy,
      ['emergency', 'narrow:1'],
      ['emergency', 'narrow:1'],
    )?.id,
    undefined,
  );
});

test('nextQuestionOf does not skip asked ids for the refine card (legacy narrow:1 repeats)', () => {
  const r = respOf(mkQ({ id: 'narrow:1', type: 'narrow', importance: 'low' }));
  assert.equal(
    nextQuestionOf(r, ['narrow:1'], REFINE_PLACEMENTS)?.id,
    'narrow:1',
  );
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
      assert.equal(
        crisisViewOf(q, urgency, []),
        expected[name][label],
        `${name} ${label} not asked`,
      );
      assert.equal(
        crisisViewOf(q, urgency, ['emergency']),
        q ? 'none' : expected[name][label],
        `${name} ${label} asked`,
      );
    }
  }
});

test('crisisViewOf: stale data only delays the medium prompt, never the high view', () => {
  assert.equal(crisisViewOf(crisisQ('before_results'), null, [], true), 'none');
  assert.equal(
    crisisViewOf(crisisQ('before_results'), null, [], false),
    'medium',
  );
  assert.equal(crisisViewOf(crisisQ('popup'), null, [], true), 'high');
  assert.equal(crisisViewOf(crisisQ('popup'), 'U-0', [], true), 'high');
  assert.equal(crisisViewOf(undefined, 'U-0', [], true), 'high');
});

test('crisisViewOf: a legacy critical question is high', () => {
  const legacy = { id: 'emergency', type: 'emergency' as const };
  assert.equal(
    crisisViewOf({ ...legacy, importance: 'critical' }, null, []),
    'high',
  );
  assert.equal(
    crisisViewOf({ ...legacy, importance: 'high' }, null, []),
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
  assert.equal(crisisWasLeft(crisisQ('popup'), ['emergency']), true);
  assert.equal(crisisWasLeft(crisisQ('popup'), ['emergency']), true);
  assert.equal(crisisWasLeft(crisisQ('popup'), []), false);
  assert.equal(crisisWasLeft(crisisQ('before_results'), ['emergency']), true);
  assert.equal(crisisWasLeft(crisisQ('before_results'), []), false);
  assert.equal(crisisWasLeft(undefined, ['emergency']), false);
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

test('popTrail: returns the last entry of the same query', () => {
  const e1 = { query: 'q', params: 'query=q' };
  const e2 = { query: 'q', params: 'query=q&asked=x' };
  assert.deepEqual(popTrail([e1, e2], 'q'), { prev: e2, rest: [e1] });
});

test('popTrail: drops entries of another query', () => {
  const old = { query: 'old', params: 'query=old' };
  assert.deepEqual(popTrail([old], 'q'), { prev: undefined, rest: [] });
  const e1 = { query: 'q', params: 'query=q' };
  assert.deepEqual(popTrail([e1, old], 'q'), { prev: e1, rest: [] });
});

test('repickChanges replaces only the answered question picks', async () => {
  const { repickChanges } =
    await import('../src/app/(app)/features/search/v2/v2-contract');
  const question = {
    id: 'area:X',
    options: ['a', 'b'].map((value) => ({ value, parameter: 'needs' })),
  } as never;
  const state = { needs: ['a', 'z'], passedNeeds: ['b', 'y'] };
  assert.deepEqual(repickChanges(question, ['b'], state), {
    needs: ['z', 'b'],
    passed_needs: ['y', 'a'],
  });
  assert.deepEqual(repickChanges(question, [], state), {
    needs: ['z'],
    passed_needs: ['y'],
  });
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
