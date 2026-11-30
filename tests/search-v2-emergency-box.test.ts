import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  EmergencyBox,
  HotlineNumbers,
  PinnedNumbers,
  emergencyAnswerClass,
  emergencyAnswerTone,
} from '../src/app/(app)/features/search/components/emergency-box';
import type {
  Answer,
  Question,
} from '../src/app/(app)/features/search/v2/question-types';
import { EMERGENCY_ANSWERS } from '../src/app/(app)/features/search/v2/v2-contract';

const answer = (value?: string): Answer => ({
  label: 'x',
  add: [],
  ...(value === undefined ? {} : { value }),
});

test('U-0 is danger, U-1 and U-2 are safe', () => {
  assert.equal(emergencyAnswerTone(answer('U-0')), 'danger');
  assert.equal(emergencyAnswerTone(answer('U-1')), 'safe');
  assert.equal(emergencyAnswerTone(answer('U-2')), 'safe');
});

test('an answer with no value, or an unknown one, is danger', () => {
  assert.equal(emergencyAnswerTone(answer()), 'danger');
  assert.equal(emergencyAnswerTone(answer('U-X')), 'danger');
  assert.equal(emergencyAnswerTone(answer('N-1')), 'danger');
});

test('the shipped emergency answers map to danger, safe, safe', () => {
  assert.deepEqual(
    EMERGENCY_ANSWERS.map((a) => emergencyAnswerTone(answer(a.value))),
    ['danger', 'safe', 'safe'],
  );
});

test('danger classes are unchanged', () => {
  assert.equal(
    emergencyAnswerClass('danger', false),
    'border-red-700 text-red-700',
  );
  assert.equal(
    emergencyAnswerClass('danger', true),
    'border-orange-400 text-orange-900',
  );
});

test('safe classes are grey in both variants, with no red or orange', () => {
  for (const soft of [false, true]) {
    const cls = emergencyAnswerClass('safe', soft);
    assert.equal(
      cls,
      'border-gray-300 bg-gray-100 text-gray-900 hover:bg-gray-200',
    );
    assert.doesNotMatch(cls, /red|orange/);
  }
});

const hotlines = [
  { label: 'Crisis', number: '988' },
  { label: 'Local', number: '555-0100' },
];

test('hotline Call buttons keep their strong color', () => {
  const strong = renderToStaticMarkup(
    createElement(HotlineNumbers, { hotlines }),
  );
  assert.match(strong, /bg-red-700 text-white/);
  assert.match(strong, /border border-red-700 bg-white text-red-700/);
  const soft = renderToStaticMarkup(
    createElement(HotlineNumbers, { hotlines, soft: true }),
  );
  assert.match(soft, /bg-orange-700 text-white/);
  assert.match(soft, /border border-orange-700 bg-white text-orange-900/);
  const pinned = renderToStaticMarkup(
    createElement(PinnedNumbers, { hotlines }),
  );
  assert.match(pinned, /bg-red-700 text-white/);
  assert.match(pinned, /border border-red-700 bg-white text-red-700/);
});

const question: Question = {
  id: 'emergency',
  text: 'Are you in danger?',
  answers: EMERGENCY_ANSWERS.map((a) => ({
    label: a.label,
    add: [],
    value: a.value,
  })),
};

const mount = async (element: ReactElement) => {
  const win = new Window();
  const calls: [string, unknown][] = [];
  Object.assign(globalThis, {
    window: win,
    document: win.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });
  (win as unknown as { umami: unknown }).umami = {
    track: (event: string, payload: unknown) => calls.push([event, payload]),
  };
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  await act(async () => root.render(element));
  return { host, root, calls };
};

test('the box renders grey safe answers and a red danger answer', async () => {
  const { host } = await mount(
    createElement(EmergencyBox, { question, hotlines }),
  );
  const buttons = [...host.querySelectorAll('button')].filter(
    (b) => b.textContent?.startsWith('Yes') || b.textContent?.startsWith('No'),
  );
  assert.equal(buttons.length, 3);
  assert.match(buttons[0].className, /border-red-700/);
  assert.doesNotMatch(buttons[0].className, /bg-gray-100/);
  for (const b of buttons.slice(1)) {
    assert.match(b.className, /bg-gray-100/);
    assert.doesNotMatch(b.className, /red|orange/);
  }
});

test('trackEmergencyShown fires once per shown box, not on a re-render', async () => {
  const { root, calls } = await mount(
    createElement(EmergencyBox, { question, hotlines, soft: true }),
  );
  const shown = () => calls.filter(([e]) => e === 'v2_emergency_shown');
  assert.equal(shown().length, 1);
  assert.deepEqual(shown()[0][1], { mode: 'box', soft: 'true' });
  await act(async () =>
    root.render(
      createElement(EmergencyBox, { question, hotlines, soft: true }),
    ),
  );
  assert.equal(shown().length, 1);
});

test('no emergency_shown event while the popup holds the announcement', async () => {
  const { calls } = await mount(
    createElement(EmergencyBox, { question, hotlines, announce: false }),
  );
  assert.equal(calls.filter(([e]) => e === 'v2_emergency_shown').length, 0);
});

test('a hotline click fires trackHotlineClick exactly once per click', async () => {
  const { host, calls } = await mount(
    createElement(HotlineNumbers, { hotlines }),
  );
  const clicks = () => calls.filter(([e]) => e === 'v2_hotline_click');
  const links = [...host.querySelectorAll('a')];
  assert.equal(links.length, 2);
  assert.equal(clicks().length, 0);
  await act(async () => links[0].click());
  assert.equal(clicks().length, 1);
  assert.deepEqual(clicks()[0][1], { source: '988', place: 'box' });
  await act(async () => links[1].click());
  await act(async () => links[1].click());
  assert.equal(clicks().length, 3);
  assert.deepEqual(clicks()[2][1], { source: 'other', place: 'box' });
});
