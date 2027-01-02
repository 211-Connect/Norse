import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  answerLabelWithOverrides,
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

test("the food money answer reads Can't afford food", () => {
  const food = { value: 'N-FOD-01', label: 'Money for Food' };
  assert.equal(shortOptionName(food, 'en'), "Can't afford food");
  assert.equal(shortOptionName(food, 'es'), 'No puedo pagar comida');
  assert.equal(shortOptionName(food, 'vi'), food.label);
});

test('every Tier 2 need has a short name', () => {
  assert.equal(NEED_TIER2_SHORT_NAMES.size, 74);
});

test('the radius wording is one pattern for every kind of place', () => {
  const say = (region: string | null, miles: number) =>
    radiusPhrase(region, miles).fallback;
  for (const region of ['place:5363000', 'zip:98101', 'state:WA', null]) {
    assert.equal(say(region, 0), '+ Add a radius');
    assert.equal(say(region, 2), 'within {{count}} miles');
  }
});

test('the question card and the closed header read one food money name', () => {
  const food = { value: 'N-FOD-01', label: 'Money for Food' };
  const other = { value: 'N-FOD-02', label: 'SNAP and Food Benefits' };
  for (const language of ['en', 'es']) {
    assert.equal(
      answerLabelWithOverrides(food, language),
      shortOptionName(food, language),
    );
  }
  assert.equal(answerLabelWithOverrides(food, 'vi'), food.label);
  assert.equal(answerLabelWithOverrides(other, 'en'), other.label);
});
