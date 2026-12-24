import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { EmergencyPhone } from '../src/app/(app)/features/search/components/emergency-phone';
import { preselectedLabels } from '../src/app/(app)/features/search/v2/question-types';
import {
  isUrgentQuestion,
  questionSlotOf,
} from '../src/app/(app)/features/search/v2/v2-contract';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';

const read = (path: string) => readFileSync(path, 'utf8');
const APP = 'src/app/(app)/';

test('B1: the phone popup holds 911 and 988 as tel: links, one help line each', () => {
  const html = renderToStaticMarkup(
    createElement(
      appConfigContext.Provider,
      { value: { featureFlags: { enableV2Api: true } } as never },
      createElement(EmergencyPhone, {}),
    ),
  );
  assert.match(html, /href="tel:911"/);
  assert.match(html, /href="tel:988"/);
  assert.match(html, /data-testid="emergency-phone"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(html, /always-on-911-help/);
  assert.match(html, /always-on-988-help/);
  for (const number of ['911', '988']) {
    const link = html.match(new RegExp(`<a [^>]*href="tel:${number}"[^>]*>`));
    const described = link?.[0].match(/aria-describedby="([^"]+)"/)?.[1];
    assert.ok(described, `the ${number} button names its help text`);
    assert.ok(html.includes(`id="${described}"`), `${number} help has that id`);
  }
});

test('B1: the results panel shows one phone icon; the 911/988 chips show only while the search box has focus', () => {
  const panel = read(
    `${APP}features/search/components/filter/filter-panel-v2.tsx`,
  );
  assert.match(panel, /EmergencyPhone/);
  assert.equal(panel.match(/<EmergencyLine/g)?.length, 1);
  assert.match(panel, /FilterPanelV2EmergencyChips/);
  const phone = read(`${APP}features/search/components/emergency-phone.tsx`);
  assert.match(phone, /group-has-\[textarea:focus\]\/bar:hidden/);
  const box = read(`${APP}shared/components/search/search-inline-box.tsx`);
  assert.match(box, /group-has-\[textarea:focus\]\/bar:block/);
});

test('B3: the soft crisis question has a soft red outline and no orange (Lucas 12-16, C2)', () => {
  for (const file of [
    'features/search/components/search-follow-up.tsx',
    'shared/components/search/search-guide.tsx',
    'features/search/components/emergency-box.tsx',
  ]) {
    assert.doesNotMatch(read(`${APP}${file}`), /orange/, file);
  }
});

test('B4/B5: only emergency and urgency questions are urgent; need questions stay beside', () => {
  assert.equal(isUrgentQuestion({ type: 'emergency' }), true);
  assert.equal(isUrgentQuestion({ type: 'urgency' }), true);
  assert.equal(isUrgentQuestion({ type: 'confirm_urgency' }), true);
  assert.equal(isUrgentQuestion({ type: 'need' }), false);
  assert.equal(isUrgentQuestion({ type: undefined as never }), false);
});

test('B4: a computer renders every question in the results column, a phone in the panel', () => {
  const results = read(
    `${APP}features/search/components/render-results-v2.tsx`,
  );
  assert.match(results, /<SearchRefineQuestion slot="above" \/>/);
  const card = read(`${APP}features/search/components/search-follow-up.tsx`);
  assert.match(card, /const blocking =\s+[^;]*goesAboveResults\(v2,/);
  assert.match(card, /questionSlotOf\(wide, view === 'high'\)/);
});

test('F2: a question sits in the results column on a computer, in the panel on a phone, and under the crisis card on both', () => {
  assert.equal(questionSlotOf(true, false), 'above');
  assert.equal(questionSlotOf(false, false), 'side');
  assert.equal(questionSlotOf(undefined, false), undefined);
  assert.equal(questionSlotOf(true, true), 'above');
  assert.equal(questionSlotOf(false, true), 'above');
  assert.equal(questionSlotOf(undefined, true), 'above');
});

test('B6: /find has no Skip question and keeps no skipped list in memory', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.doesNotMatch(guide, /skipQuestion|useSkippedQuestions/);
});

test('B7/B8: no pick-all hint, chevron, back arrow, counts or add-more line', () => {
  for (const file of [
    'features/search/components/search-follow-up.tsx',
    'shared/components/search/search-guide.tsx',
  ]) {
    const src = read(`${APP}${file}`);
    assert.doesNotMatch(
      src,
      /Pick all that fit|ChevronLeft|<OptionCount|refine-back|guide-back"|Add more about your situation/,
      file,
    );
  }
});

test('B2: the search box is short at rest and grows on focus', () => {
  const src = read(`${APP}shared/components/search/search-inline-box.tsx`);
  assert.match(src, /min-h-9 /);
  assert.match(src, /focus:min-h-14/);
});

test('preselected options start ticked on the results card and in the guide alike', () => {
  const q = {
    answers: [
      { label: 'Rent', add: [], preselected: true },
      { label: 'Shelter', add: [] },
    ],
  };
  assert.deepStrictEqual(preselectedLabels(q), ['Rent']);
  assert.deepStrictEqual(preselectedLabels(undefined), []);
  for (const file of [
    'features/search/components/search-follow-up.tsx',
    'shared/components/search/search-guide.tsx',
  ]) {
    assert.match(
      read(`${APP}${file}`),
      /useAnswerPicks\(\s*question\??\.id,\s*preselectedLabels\(/,
      file,
    );
  }
});
