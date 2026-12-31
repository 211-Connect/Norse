import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answerChanges,
  crisisAnswerOf,
  crisisViewOf,
  followUpSafety,
  guideQuestionOf,
  isTier1ListQuestion,
  nothingFitsOf,
  nextV2Params,
  otherChanges,
  refineQuestionOf,
  withKeptAnswers,
  type NeedMarks,
  type V2Question,
  type V2Response,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';

const none: NeedMarks = { needs: [], notNeeded: [], unanswered: [] };

const needQuestion = (
  id: string,
  codes: string[],
  preselected: string[] = [],
  placement: V2Question['placement'] = 'before_results',
): V2Question => ({
  id,
  kind: id.split(':')[0] as V2Question['kind'],
  about: id.split(':')[1] ?? '',
  type: 'need',
  placement,
  stem: 'Which fits?',
  options: codes.map((value) => ({
    label: value,
    parameter: 'needs' as const,
    value,
    ...(preselected.includes(value) && { preselected: true }),
  })),
  multi_select: true,
  allow_other: true,
  none_of_these: true,
});

const AREAS = ['N-HOU', 'N-FOD', 'N-MON'];
const start = needQuestion('start', AREAS);
const foodKinds = needQuestion('area:N-FOD', ['N-FOD-01', 'N-FOD-02']);

test('a pick marks the other options not_needed', () => {
  assert.deepStrictEqual(answerChanges(start, ['N-HOU'], none), {
    needs: ['N-HOU'],
    not_needed: ['N-FOD', 'N-MON'],
    passed_needs: null,
  });
});

test('Skip with no pick marks the options unanswered', () => {
  assert.deepStrictEqual(answerChanges(start, [], none), {
    unanswered: AREAS,
  });
});

test('Skip with an unticked guess marks the guess not_needed and the rest unanswered', () => {
  const q = needQuestion('area:N-FOD', ['N-FOD-01', 'N-FOD-02'], ['N-FOD-01']);
  assert.deepStrictEqual(answerChanges(q, [], none), {
    not_needed: ['N-FOD-01'],
    unanswered: ['N-FOD-02'],
    passed_needs: null,
  });
});

test('None marks every option not_needed', () => {
  assert.deepStrictEqual(answerChanges(start, [], none, 'none'), {
    not_needed: AREAS,
    passed_needs: null,
  });
});

test('None under a guessed area also marks the area itself not_needed', () => {
  assert.deepStrictEqual(answerChanges(foodKinds, [], none, 'none'), {
    not_needed: ['N-FOD-01', 'N-FOD-02', 'N-FOD'],
    passed_needs: null,
  });
});

test('None under a picked area keeps the area', () => {
  const state = { ...none, needs: ['N-FOD'] };
  assert.deepStrictEqual(answerChanges(foodKinds, [], state, 'none'), {
    not_needed: ['N-FOD-01', 'N-FOD-02'],
    passed_needs: null,
  });
});

test('a code lives in one list: a pick leaves the other lists', () => {
  const state = { needs: [], notNeeded: ['N-HOU'], unanswered: ['N-FOD'] };
  const changes = answerChanges(start, ['N-HOU', 'N-FOD'], state);
  assert.deepStrictEqual(changes.needs, ['N-HOU', 'N-FOD']);
  assert.deepStrictEqual(changes.not_needed, ['N-MON']);
  assert.deepStrictEqual(changes.unanswered, []);
});

test('Skip never un-declines an earlier not_needed', () => {
  const state = { ...none, notNeeded: ['N-FOD-02'] };
  const changes = answerChanges(foodKinds, [], state);
  assert.equal('not_needed' in changes, false);
  assert.deepStrictEqual(changes.unanswered, ['N-FOD-01']);
});

test('the weak-match question marks nothing for unpicked options on a pick', () => {
  const q = needQuestion('no_match', AREAS);
  assert.deepStrictEqual(answerChanges(q, ['N-HOU'], none), {
    needs: ['N-HOU'],
  });
});

test('the kind of a question sets its answer rules, whatever its id says', () => {
  const renamed = { ...needQuestion('no_match', AREAS), id: 'q1' };
  assert.deepStrictEqual(answerChanges(renamed, ['N-HOU'], none), {
    needs: ['N-HOU'],
  });
  assert.deepStrictEqual(
    otherChanges(renamed, 'zzqx', 'rent', none).unanswered,
    [],
  );
  assert.equal(guideQuestionOf(responseOf(start, renamed), 3)?.id, 'q1');
  assert.equal(isTier1ListQuestion(renamed), true);

  const unnamed = { ...foodKinds, id: 'area:N-FOD', kind: undefined };
  assert.deepStrictEqual(answerChanges(unnamed, [], none, 'none').not_needed, [
    'N-FOD-01',
    'N-FOD-02',
  ]);
});

const URGENCY_OPTIONS = ['U-1', 'U-3'].map((value) => ({
  label: value,
  parameter: 'urgency' as const,
  value,
}));
const mixed: V2Question = {
  ...foodKinds,
  options: [
    { ...foodKinds.options[0], urgency: 'U-1' },
    foodKinds.options[1],
    ...URGENCY_OPTIONS,
  ],
};
const marked = {
  needs: ['N-FOD-01', 'N-MON'],
  notNeeded: ['N-FOD-02'],
  unanswered: ['N-LEG'],
};

const ADDRESSES: [
  string,
  V2Question,
  string[],
  'skip' | 'none',
  typeof none,
  string,
][] = [
  [
    'pick',
    start,
    ['N-FOD'],
    'skip',
    none,
    'needs=N-FOD&not_needed=N-HOU,N-MON',
  ],
  [
    'two picks',
    start,
    ['N-MON', 'N-HOU'],
    'skip',
    none,
    'needs=N-HOU,N-MON&not_needed=N-FOD',
  ],
  ['skip', start, [], 'skip', none, 'unanswered=N-HOU,N-FOD,N-MON'],
  ['none', start, [], 'none', none, 'not_needed=N-HOU,N-FOD,N-MON'],
  [
    'none of an area',
    foodKinds,
    [],
    'none',
    none,
    'not_needed=N-FOD-01,N-FOD-02,N-FOD',
  ],
  [
    'weak match pick',
    needQuestion('no_match', AREAS),
    ['N-HOU'],
    'skip',
    none,
    'needs=N-HOU',
  ],
  [
    'weak match skip',
    needQuestion('no_match', AREAS),
    [],
    'skip',
    none,
    'unanswered=N-HOU,N-FOD,N-MON',
  ],
  [
    'weak match none',
    needQuestion('no_match', AREAS),
    [],
    'none',
    none,
    'not_needed=N-HOU,N-FOD,N-MON',
  ],
  [
    'need with its own urgency',
    mixed,
    ['N-FOD-01'],
    'skip',
    none,
    'needs=N-FOD-01&not_needed=N-FOD-02&urgency=U-1',
  ],
  [
    'need and time',
    mixed,
    ['N-FOD-01', 'U-3'],
    'skip',
    none,
    'needs=N-FOD-01&not_needed=N-FOD-02&urgency=U-3',
  ],
  [
    'time only',
    mixed,
    ['U-3'],
    'skip',
    none,
    'unanswered=N-FOD-01,N-FOD-02&urgency=U-3',
  ],
  [
    'skip of a mixed question',
    mixed,
    [],
    'skip',
    none,
    'unanswered=N-FOD-01,N-FOD-02&urgency=U-X',
  ],
  ['skip after marks', foodKinds, [], 'skip', marked, ''],
  [
    'pick after marks',
    foodKinds,
    ['N-FOD-02'],
    'skip',
    marked,
    'needs=N-MON,N-FOD-02&not_needed=N-FOD-01',
  ],
];

for (const [name, question, picked, how, marks, address] of ADDRESSES) {
  test(`the address after an answer: ${name}`, () => {
    const changes = answerChanges(question, picked, marks, how);
    const written = nextV2Params(new URLSearchParams(), changes);
    written.sort();
    assert.equal(decodeURIComponent(written.toString()), address);
  });
}

test('an urgency skip stays U-X and writes no mark', () => {
  const q: V2Question = {
    ...needQuestion('urgency_ask', []),
    type: 'urgency',
    options: [
      { label: 'Today', parameter: 'urgency', value: 'U-1' },
      { label: 'Later', parameter: 'urgency', value: 'U-3' },
    ],
  };
  assert.deepStrictEqual(answerChanges(q, [], none), { urgency: 'U-X' });
  assert.deepStrictEqual(answerChanges(q, ['U-3'], none), { urgency: 'U-3' });
});

test('the emergency card answers write crisis (and urgency for safe)', () => {
  const q: V2Question = {
    ...needQuestion('emergency', []),
    type: 'emergency',
    placement: 'popup',
    options: ['U-0', 'U-1', 'U-2'].map((value) => ({
      label: value,
      parameter: 'urgency' as const,
      value,
    })),
  };
  assert.deepStrictEqual(answerChanges(q, ['U-0'], none), { crisis: 'yes' });
  assert.deepStrictEqual(answerChanges(q, ['U-1'], none), {
    crisis: 'no',
    urgency: 'U-1',
  });
  assert.deepStrictEqual(answerChanges(q, ['U-2'], none), {
    crisis: 'no',
    urgency: 'U-2',
  });
  assert.deepStrictEqual(answerChanges(q, [], none), { crisis: 'unanswered' });
});

test('an old passed_needs option from an older API still marks not_needed', () => {
  const q: V2Question = {
    ...needQuestion('q', []),
    options: [
      { label: 'Not this', parameter: 'passed_needs', value: 'N-MON-02' },
    ],
  };
  assert.deepStrictEqual(answerChanges(q, ['N-MON-02'], none), {
    not_needed: ['N-MON-02'],
    passed_needs: null,
  });
});

test('isTier1ListQuestion: start, spread and no_match only', () => {
  assert.equal(isTier1ListQuestion(start), true);
  assert.equal(isTier1ListQuestion(needQuestion('spread', AREAS)), true);
  assert.equal(isTier1ListQuestion(needQuestion('no_match', AREAS)), true);
  assert.equal(isTier1ListQuestion(foodKinds), false);
  assert.equal(
    isTier1ListQuestion(needQuestion('broaden:N-HOU', AREAS)),
    false,
  );
});

test('crisisAnswerOf reads crisis, with old links mapped', () => {
  const p = (q: string) => new URLSearchParams(q);
  assert.equal(crisisAnswerOf(p('crisis=yes')), 'yes');
  assert.equal(crisisAnswerOf(p('crisis=no')), 'no');
  assert.equal(crisisAnswerOf(p('crisis=unanswered')), 'unanswered');
  assert.equal(crisisAnswerOf(p('crisis=declined')), 'no');
  assert.equal(crisisAnswerOf(p('urgency=U-0')), 'yes');
  assert.equal(crisisAnswerOf(p('crisis=no&urgency=U-0')), 'no');
  assert.equal(crisisAnswerOf(p('urgency=U-1')), null);
  assert.equal(crisisAnswerOf(p('crisis=bogus')), null);
});

test('crisisViewOf: the crisis answer decides', () => {
  const popup = {
    id: 'emergency',
    type: 'emergency' as const,
    placement: 'popup' as const,
  };
  const soft = { ...popup, placement: 'before_results' as const };
  assert.equal(crisisViewOf(popup, null, null), 'high');
  assert.equal(crisisViewOf(popup, null, 'yes'), 'high');
  assert.equal(crisisViewOf(popup, null, 'no'), 'none');
  assert.equal(crisisViewOf(popup, null, 'unanswered'), 'none');
  assert.equal(crisisViewOf(soft, null, null), 'medium');
  assert.equal(crisisViewOf(soft, null, 'no'), 'none');
  assert.equal(crisisViewOf(undefined, null, 'yes'), 'high');
  assert.equal(crisisViewOf(undefined, null, null), 'none');
  assert.equal(crisisViewOf(soft, 'U-1', null), 'none');
});

const responseOf = (...questions: V2Question[]) =>
  ({
    clarification: { rules_version: 'r', questions },
  }) as unknown as V2Response;

test('guideQuestionOf: the API hides answered questions; Norse only counts answers', () => {
  const r = responseOf(start, foodKinds);
  assert.equal(guideQuestionOf(r, 0)?.id, 'start');
  assert.equal(guideQuestionOf(r, 2)?.id, 'start');
  assert.equal(guideQuestionOf(r, 3), undefined);
  const noMatch = needQuestion('no_match', AREAS);
  assert.equal(guideQuestionOf(responseOf(start, noMatch), 3)?.id, 'no_match');
  const emergency = {
    ...needQuestion('emergency', []),
    type: 'emergency' as const,
    placement: 'popup' as const,
  };
  assert.equal(guideQuestionOf(responseOf(emergency), 9), undefined);
});

test('refineQuestionOf: no asked list; the soft emergency is not an answer card', () => {
  const soft = {
    ...needQuestion('emergency', []),
    type: 'emergency' as const,
    placement: 'before_results' as const,
  };
  assert.equal(refineQuestionOf(responseOf(soft)), undefined);
  assert.equal(refineQuestionOf(responseOf(foodKinds))?.id, 'area:N-FOD');
});

test('otherChanges: the text joins the query; marks stay; Other leaves its options unanswered', () => {
  const changes = otherChanges(foodKinds, 'food', 'for kids', {
    needs: [],
    notNeeded: ['N-MON'],
    unanswered: [],
  });
  assert.match(String(changes.query), /^food.+for kids$/);
  assert.deepStrictEqual(changes.not_needed, ['N-MON']);
  assert.deepStrictEqual(changes.unanswered, ['N-FOD-01', 'N-FOD-02']);
  assert.equal('asked' in changes, false);
  assert.equal(changes.crisis, null);
  assert.equal(changes.urgency, null);
});

test('followUpSafety: keeps a seen crisis answer unless the new text is a crisis', () => {
  const seen = { crisis: 'no', urgency: 'U-1' };
  assert.deepStrictEqual(followUpSafety(seen, false), {
    crisis: 'no',
    urgency: 'U-1',
  });
  assert.deepStrictEqual(followUpSafety(seen, true), {
    crisis: null,
    urgency: null,
  });
  assert.deepStrictEqual(
    followUpSafety({ crisis: null, urgency: null }, false),
    {
      crisis: null,
      urgency: null,
    },
  );
  assert.deepStrictEqual(
    followUpSafety(
      { crisis: 'no', urgency: 'U-1', foreignUrgency: true },
      false,
    ),
    { crisis: null, urgency: null },
  );
});

test('a new query text drops the marks; the same text keeps them', () => {
  const current = new URLSearchParams(
    'query=help&needs=N-HOU&not_needed=N-FOD&unanswered=N-MON&crisis=no&urgency=U-1',
  );
  const fresh = nextV2Params(current, { query: 'rent' });
  for (const key of [
    'needs',
    'not_needed',
    'unanswered',
    'crisis',
    'urgency',
  ]) {
    assert.equal(fresh.has(key), false, key);
  }
  const same = nextV2Params(current, { query: 'help', page: null });
  assert.equal(same.get('not_needed'), 'N-FOD');
  assert.equal(same.get('unanswered'), 'N-MON');
});

test('withKeptAnswers keeps the new marks across a place change', () => {
  const kept = withKeptAnswers(
    '/search?query=help&location=Tacoma',
    new URLSearchParams(
      'query=help&needs=N-HOU&not_needed=N-FOD&unanswered=N-MON&crisis=no',
    ),
  );
  const p = new URLSearchParams(kept.split('?')[1]);
  assert.equal(p.get('not_needed'), 'N-FOD');
  assert.equal(p.get('unanswered'), 'N-MON');
  assert.equal(p.get('crisis'), 'no');
});

test('buildV2Url forwards the marks and the new crisis values; old links still pass', () => {
  const url = (q: string) =>
    new URL(buildV2Url('http://api', new URLSearchParams(q), 't'));
  const sent = url(
    'query=help&needs=N-HOU&not_needed=N-FOD&unanswered=N-MON&crisis=unanswered',
  ).searchParams;
  assert.equal(sent.get('not_needed'), 'N-FOD');
  assert.equal(sent.get('unanswered'), 'N-MON');
  assert.equal(sent.get('crisis'), 'unanswered');
  for (const [value, forwarded] of [
    ['yes', 'yes'],
    ['no', 'no'],
    ['declined', 'no'],
  ]) {
    assert.equal(
      url(`query=x&crisis=${value}`).searchParams.get('crisis'),
      forwarded,
    );
  }
  assert.equal(url('query=x&crisis=bogus').searchParams.has('crisis'), false);
  assert.equal(
    url('query=x&passed_needs=N-FOD').searchParams.get('not_needed'),
    'N-FOD',
  );
  assert.equal(url('query=x&asked=location').searchParams.has('asked'), false);
});

test('nothingFitsOf: no question, no needs, some not_needed shows the type-your-own card', () => {
  assert.equal(nothingFitsOf(undefined, [], ['N-HOU-01']), true);
  assert.equal(nothingFitsOf(undefined, ['N-HOU-01'], ['N-FOO-01']), false);
  assert.equal(nothingFitsOf(undefined, [], []), false);
  assert.equal(
    nothingFitsOf(needQuestion('start', AREAS), [], ['N-HOU-01']),
    false,
  );
});

test('guide: a crisis view finishes even when nothing fits', async () => {
  const { readFileSync } = await import('node:fs');
  const src = readFileSync(
    'src/app/(app)/shared/components/search/search-guide.tsx',
    'utf8',
  );
  assert.match(
    src,
    /\(view !== 'none' \|\| \(!nothingFits && !showLocation && !question\)\)/,
  );
});

test('a Yes on the danger question writes crisis=yes even when the reply carries no options', () => {
  const q: V2Question = {
    ...needQuestion('emergency', []),
    type: 'emergency',
    placement: 'before_results',
    options: [],
  };
  assert.deepStrictEqual(answerChanges(q, ['U-0'], none), { crisis: 'yes' });
});
