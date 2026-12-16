import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  shortOptionName,
  NEED_TIER2_SHORT_NAMES,
} from '../src/app/(app)/features/search/v2/need-tier1-names';
import { visibleOptions } from '../src/app/(app)/features/search/v2/v2-contract';
import { radiusPhrase } from '../src/app/(app)/shared/lib/radius-phrase';

const urgency = ['U-1', 'U-2', 'U-3', 'U-4'].map((value) => ({
  label: value,
  value,
  preselected: false,
}));
const values = (options: { value: string }[]) => options.map((o) => o.value);

test('How soon shows Today, This week and Planning ahead; Later waits', () => {
  for (const limit of [undefined, 3]) {
    const { shown, hidden } = visibleOptions({}, urgency, false, limit);
    assert.deepEqual(values(shown), ['U-1', 'U-2', 'U-4']);
    assert.equal(hidden, 1);
  }
});

test('a pre-ticked Later shows without a click', () => {
  const ticked = urgency.map((o) => ({ ...o, preselected: o.value === 'U-3' }));
  assert.ok(values(visibleOptions({}, ticked, false).shown).includes('U-3'));
});

test('the pinned question names an answer in one or two words', () => {
  const meals = { value: 'N-FOD-04', label: 'Help Getting or Cooking Meals' };
  assert.equal(shortOptionName(meals, 'en'), 'Getting meals');
  assert.equal(shortOptionName(meals, 'es'), 'Recibir comidas');
  assert.equal(shortOptionName(meals, 'vi'), meals.label);
  assert.equal(shortOptionName({ value: 'x', label: 'Own' }, 'en'), 'Own');
});

test('every Tier 2 need has a short name', () => {
  assert.equal(NEED_TIER2_SHORT_NAMES.size, 74);
});

test('the radius wording stays true for each kind of place', () => {
  const say = (region: string | null, miles: number) =>
    radiusPhrase(region, miles).fallback;
  assert.equal(say('place:5363000', 0), 'within city limits');
  assert.equal(say('county:53033', 0), 'within county lines');
  assert.equal(say('zip:98101', 0), 'within this ZIP code');
  assert.equal(say('state:WA', 0), 'within the state');
  assert.equal(say('zip:98101', 2), 'and {{count}} miles around it');
  assert.equal(say(null, 2), 'based within {{count}} miles of it');
  assert.equal(say(null, 0), 'from any distance');
});
