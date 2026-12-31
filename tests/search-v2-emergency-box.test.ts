import assert from 'node:assert/strict';
import test from 'node:test';
import { Window } from 'happy-dom';
import { act, createElement, type ReactElement } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  CrisisCard,
  EmergencyBox,
  HotlineNumbers,
  emergencyAnswerClass,
  emergencyAnswerTone,
} from '../src/app/(app)/features/search/components/emergency-box';
import type {
  Answer,
  Question,
} from '../src/app/(app)/features/search/v2/question-types';

const SAMPLE_ANSWERS = [
  { label: 'Yes, I am in danger', value: 'U-0' },
  { label: 'No, I am safe, I need help today', value: 'U-1' },
  { label: 'No, I am safe, I need help this week', value: 'U-2' },
];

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

test('a U-0, U-1, U-2 list maps to danger, safe, safe', () => {
  assert.deepEqual(
    SAMPLE_ANSWERS.map((a) => emergencyAnswerTone(answer(a.value))),
    ['danger', 'safe', 'safe'],
  );
});

test('danger classes: red when strong, the theme blue when soft', () => {
  assert.equal(
    emergencyAnswerClass('danger', false),
    'border-red-700 text-red-700',
  );
  assert.equal(
    emergencyAnswerClass('danger', true),
    'border-primary text-primary',
  );
});

test('safe classes are grey in both variants, with no red or orange', () => {
  for (const soft of [false, true]) {
    const cls = emergencyAnswerClass('safe', soft);
    assert.equal(
      cls,
      'border-gray-500 bg-gray-100 text-gray-900 hover:bg-gray-200',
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
  assert.match(soft, /bg-primary text-primary-foreground/);
  assert.match(soft, /border border-primary bg-white text-primary/);
});

const question: Question = {
  id: 'emergency',
  text: 'Are you in danger?',
  answers: SAMPLE_ANSWERS.map((a) => ({
    label: a.label,
    add: [],
    value: a.value,
  })),
};

const clickTestId = (
  host: { querySelector: (s: string) => unknown },
  id: string,
) =>
  (
    host.querySelector(`[data-testid="${id}"]`) as { click: () => void }
  ).click();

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

test('CrisisCard: 911 and 988 call links, Text 988 on phones, no dialog', async () => {
  const { host, calls } = await mount(
    createElement(CrisisCard, {
      questionId: 'emergency',
      onNotCrisis: () => {},
    }),
  );
  const card = host.querySelector('[data-testid="crisis-card"]')!;
  assert.equal(card.getAttribute('role'), 'alert');
  assert.equal(card.getAttribute('aria-label'), 'Emergency help');
  assert.match(card.className, /border-2 border-red-700 bg-red-50/);
  assert.equal(
    host.querySelector('h2')?.textContent,
    'Help is available right now',
  );
  const c911 = host.querySelector('[data-testid="crisis-call-911"]')!;
  const c988 = host.querySelector('[data-testid="crisis-call-988"]')!;
  assert.match(c911.getAttribute('href') ?? '', /^tel:/);
  assert.match(c988.getAttribute('href') ?? '', /^tel:/);
  assert.match(c911.className, /min-h-14/);
  assert.match(c911.className, /bg-red-700 text-white/);
  assert.match(c988.className, /bg-gray-900 text-white/);
  const text = host.querySelector('[data-testid="crisis-text-988"]')!;
  assert.equal(text.getAttribute('href'), 'sms:988');
  assert.match(text.className, /md:hidden/);
  assert.match(
    host.textContent ?? '',
    /Calling for someone else\? 988 helps you help them\./,
  );
  assert.equal(host.querySelector('[role="dialog"]'), null);
  const shown = calls.filter(([e]) => e === 'v2_emergency_shown');
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0][1], { mode: 'card', soft: 'false' });
});

test('CrisisCard: the phone links call the handler and toggle the location step', async () => {
  let left = 0;
  const { host } = await mount(
    createElement(CrisisCard, {
      questionId: 'emergency',
      onNotCrisis: () => (left += 1),
      locationStep: createElement('div', { 'data-testid': 'place' }),
    }),
  );
  const notCrisis = host.querySelector('[data-testid="crisis-not-crisis"]')!;
  const call988 = host.querySelector('[data-testid="crisis-call-988"]')!;
  const order = [...host.querySelectorAll('[data-testid]')].map((el) =>
    el.getAttribute('data-testid'),
  );
  assert.ok(
    order.indexOf('crisis-not-crisis') > order.indexOf('crisis-call-988'),
  );
  assert.ok(call988);
  const someoneElse = [...host.querySelectorAll('p')].find((el) =>
    /someone else/.test(el.textContent ?? ''),
  )!;
  assert.equal(someoneElse.nextElementSibling, notCrisis);
  assert.match(notCrisis.className, /text-blue-700/);
  assert.match(notCrisis.className, /underline/);
  assert.equal(host.querySelector('[data-testid="place"]'), null);
  await act(async () => clickTestId(host, 'crisis-add-location'));
  assert.ok(host.querySelector('[data-testid="place"]'));
  await act(async () => clickTestId(host, 'crisis-not-crisis'));
  assert.equal(left, 1);
});

test('EmergencyBox prompt: two buttons, no hotlines, status role, tracked as prompt', async () => {
  const picked: string[] = [];
  const { host, calls } = await mount(
    createElement(EmergencyBox, {
      soft: true,
      hotlines,
      prompt: {
        title: 'Going through a lot?',
        actions: [
          {
            label: 'Yes, now',
            testId: 'crisis-yes-now',
            params: new URLSearchParams('query=unsafe&crisis=yes'),
            onClick: () => picked.push('yes'),
          },
          {
            label: "I'm okay",
            testId: 'crisis-okay',
            params: new URLSearchParams('query=unsafe&crisis=no'),
            onClick: () => picked.push('okay'),
          },
        ],
      },
    }),
  );
  const box = host.querySelector('[data-testid="crisis-prompt"]')!;
  assert.equal(box.getAttribute('role'), 'status');
  assert.equal(host.querySelector('[data-testid="search-hotline"]'), null);
  assert.match(box.className, /border-\[#d98c8c\]/);
  assert.match(box.className, /\bbg-white\b/);
  assert.doesNotMatch(
    box.innerHTML + box.className,
    /orange|blue|text-primary/,
  );
  for (const id of ['crisis-yes-now', 'crisis-okay']) {
    const answer = host.querySelector(`[data-testid="${id}"]`)!;
    assert.match(answer.className, /\bborder-0\b.*\bbg-gray-100\b/);
    assert.match(answer.className, /\bshadow-none\b/);
  }
  await act(async () => clickTestId(host, 'crisis-yes-now'));
  await act(async () => clickTestId(host, 'crisis-okay'));
  assert.deepEqual(picked, ['yes', 'okay']);
  const shown = calls.filter(([e]) => e === 'v2_emergency_shown');
  assert.deepEqual(shown[0][1], { mode: 'prompt', soft: 'true' });
});

test('EmergencyBox prompt: Yes and No work before the page script runs', async () => {
  const { renderToStaticMarkup } = await import('react-dom/server');
  const search = 'query=I feel unsafe&coords=-122.3,47.6';
  const page = document.createElement('div');
  page.innerHTML = renderToStaticMarkup(
    createElement(EmergencyBox, {
      soft: true,
      prompt: {
        title: 'Are you in danger?',
        actions: ['yes', 'no'].map((value) => ({
          label: value,
          testId: value,
          params: new URLSearchParams(`${search}&crisis=${value}`),
          onClick: () => {},
        })),
      },
    }),
  );
  for (const value of ['yes', 'no']) {
    const button = page.querySelector<HTMLButtonElement>(
      `[data-testid="${value}"]`,
    )!;
    assert.equal(button.type, 'submit');
    assert.equal(button.form?.method, 'get');
    const sent = [...button.form!.querySelectorAll('input')].map(
      (input) => [input.name, input.value] as const,
    );
    assert.deepEqual(sent, [
      ['query', 'I feel unsafe'],
      ['coords', '-122.3,47.6'],
      ['crisis', value],
    ]);
  }
});
