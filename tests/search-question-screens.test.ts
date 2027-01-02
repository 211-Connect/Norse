import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { Window } from 'happy-dom';

import type { V2Question } from '../src/app/(app)/features/search/v2/v2-contract';

const win = new Window({ url: 'https://tenant.test/search?query=food' });
win.matchMedia = ((query: string) => ({
  matches: false,
  media: query,
  addEventListener: () => {},
  removeEventListener: () => {},
})) as unknown as typeof win.matchMedia;
Object.assign(globalThis, {
  window: win,
  document: win.document,
  Event: win.Event,
  HTMLElement: win.HTMLElement,
  ResizeObserver: win.ResizeObserver,
  getComputedStyle: win.getComputedStyle.bind(win),
  requestAnimationFrame: win.requestAnimationFrame.bind(win),
  cancelAnimationFrame: win.cancelAnimationFrame.bind(win),
  IS_REACT_ACT_ENVIRONMENT: true,
});

const load = createRequire(import.meta.filename);
const replace = (specifier: string, exports: object) => {
  const id = load.resolve(specifier);
  load.cache[id] = {
    id,
    filename: id,
    loaded: true,
    exports,
  } as unknown as NodeJS.Module;
};

const FEATURE = '../src/app/(app)/features/search';
const SHARED = '../src/app/(app)/shared';

type World = {
  view: 'none' | 'medium' | 'high';
  wide: boolean;
  questions: V2Question[];
  answered: boolean;
  notNeeded: string[];
};

let world: World;
let calls: unknown[][] = [];

const record =
  (name: string) =>
  (...args: unknown[]) => {
    calls.push([name, ...args]);
  };

const font = () => ({});
replace('next/font/google', {
  Geist: font,
  Geist_Mono: font,
  Inter: font,
  Open_Sans: font,
});
replace('next/navigation', {
  useSearchParams: () => new URLSearchParams('query=food'),
  usePathname: () => '/search',
  useRouter: () => ({ push: () => {}, replace: () => {} }),
});
replace(`${SHARED}/hooks/use-app-config`, {
  useAppConfig: () => ({
    tenantId: 'tenant',
    featureFlags: { enableV2Api: true },
    contact: { number: '555-0199' },
    search: {},
  }),
});
replace(`${SHARED}/hooks/use-breakpoint`, {
  useMeasuredBreakpoint: () => world.wide,
});
replace(`${SHARED}/context/view-mode-provider`, {
  useViewMode: () => 'guided',
});
replace(`${FEATURE}/v2/v2-analytics`, {
  trackQuestionShown: record('shown'),
  trackQuestionAnswered: record('answered'),
  trackEmergencyShown: () => {},
});
replace(`${FEATURE}/v2/use-crisis`, {
  useCrisis: () => ({
    view: world.view,
    emergencyQ: world.questions.find((q) => q.type === 'emergency'),
  }),
});
replace(`${FEATURE}/v2/use-v2-search`, {
  ...(load(`${FEATURE}/v2/use-v2-search`) as object),
  useV2Search: () => ({
    data: {
      search: { hits: { total: 0, hits: [] } },
      intent: {},
      clarification: { questions: world.questions },
    },
    isFetching: false,
    isPlaceholderData: false,
    query: 'food',
  }),
  useV2Url: () => ({
    refine: false,
    params: new URLSearchParams('query=food'),
    crisis: null,
    needs: [],
    notNeeded: world.notNeeded,
    unanswered: [],
    foreignUrgency: false,
  }),
  useV2Navigate: () => ({
    answer: record('answer'),
    write: record('write'),
    isPending: false,
  }),
  useAnswerBack: () => ({
    canGoBack: world.answered,
    answered: world.answered,
    back: record('back'),
    clearAnswers: record('clear'),
  }),
  useDangerTextCheck: () => async () => false,
  useNeedLabels: () => new Map(),
});

const { act, createElement } = load('react') as typeof import('react');
const { createRoot } = load(
  'react-dom/client',
) as typeof import('react-dom/client');
const { renderToStaticMarkup } = load(
  'react-dom/server',
) as typeof import('react-dom/server');
const { createStore, Provider } = load('jotai') as typeof import('jotai');
const i18next = load('i18next') as typeof import('i18next').default;
const { I18nextProvider, initReactI18next } = load(
  'react-i18next',
) as typeof import('react-i18next');
const { SearchRefineQuestion } = load(
  `${FEATURE}/components/search-follow-up`,
) as typeof import('../src/app/(app)/features/search/components/search-follow-up');

const option = (value: string, label: string) => ({
  value,
  label,
  parameter: 'needs' as const,
});

const question = (changes: Partial<V2Question> = {}): V2Question => ({
  id: 'q1',
  type: 'need',
  placement: 'with_results',
  stem: 'What kind of help?',
  options: [option('A', 'Groceries'), option('B', 'Hot meals')],
  multi_select: false,
  allow_other: false,
  none_of_these: false,
  ...changes,
});

const danger = question({
  id: 'urgency_ask',
  type: 'emergency',
  stem: 'Are you in danger?',
  options: [option('U-0', 'Yes')],
});

const given = (changes: Partial<World>) => {
  world = {
    view: 'none',
    wide: true,
    questions: [question()],
    answered: false,
    notNeeded: [],
    ...changes,
  };
  calls = [];
};

const i18n = i18next.createInstance();
void i18n
  .use(initReactI18next)
  .init({ lng: 'en', resources: {}, initAsync: false });

const tree = () =>
  createElement(
    I18nextProvider,
    { i18n },
    createElement(
      Provider,
      { store: createStore() },
      createElement(SearchRefineQuestion, {
        slot: world.wide ? 'above' : 'side',
      }),
    ),
  );

let unmount = () => {};
afterEach(() => unmount());

async function mount() {
  const host = win.document.createElement('div');
  win.document.body.appendChild(host);
  const root = createRoot(host as unknown as Element);
  await act(async () => root.render(tree()));
  unmount = () => {
    act(() => root.unmount());
    host.remove();
    unmount = () => {};
  };
  const all = (selector: string) =>
    Array.from(
      host.querySelectorAll(selector),
    ) as unknown as HTMLButtonElement[];
  const one = (testId: string) => all(`[data-testid="${testId}"]`)[0];
  const press = (element: HTMLElement) => act(async () => element.click());
  return { all, one, press };
}

const named = (name: string) => calls.filter(([call]) => call === name);

test('the danger question shows Yes and No and nothing else to refine', async () => {
  given({ view: 'medium', questions: [danger] });
  const page = await mount();

  assert.ok(page.one('crisis-prompt'));
  assert.equal(page.one('search-refine-question'), undefined);
  assert.equal(page.one('answers-box'), undefined);

  await page.press(page.one('crisis-okay'));
  assert.deepEqual(named('write')[0][1], { crisis: 'no' });
  await page.press(page.one('crisis-yes-now'));
  assert.deepEqual(named('answer')[0][2], ['U-0']);
});

test('the danger question is a form that works before the page script', () => {
  given({ view: 'medium', questions: [danger] });
  const html = renderToStaticMarkup(tree());

  assert.equal(html.match(/<form[^>]*method="get"/g)?.length, 2);
  assert.match(html, /name="crisis" value="no"/);
  assert.equal(html.match(/type="submit"/g)?.length, 2);
});

test('with every question answered the answers box clears them', async () => {
  given({ questions: [], answered: true });
  const page = await mount();

  assert.equal(page.one('search-refine-question'), undefined);
  assert.equal(page.one('refine-nothing-fits'), undefined);
  await page.press(page.one('clear-answers'));
  await page.press(page.one('question-back'));
  assert.equal(named('clear').length, 1);
  assert.equal(named('back').length, 1);
});

test('with nothing answered and no question the column stays empty', async () => {
  given({ questions: [] });
  const page = await mount();

  assert.equal(page.all('*').length, 0);
});

test('when no answer fitted the person is asked in their own words', async () => {
  given({ questions: [], notNeeded: ['A'] });
  const page = await mount();

  assert.ok(page.one('refine-nothing-fits'));
});

test('a question beside the results starts as a closed row and opens on a tap', async () => {
  given({});
  const page = await mount();
  const toggle = page.one('refine-toggle');

  assert.equal(
    page.one('search-refine-question').getAttribute('data-question'),
    'q1',
  );
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(page.all('[role=group] [data-testid="option-card"]').length, 2);
  assert.equal(named('shown').length, 1);
  assert.equal(page.one('question-back'), undefined);

  await page.press(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'true');

  await page.press(page.all('[role=group] button')[1]);
  assert.deepEqual(named('answer')[0][2], ['B']);
});

test('a question above the results is open and a computer cannot close it', async () => {
  given({ questions: [question({ placement: 'before_results' })] });
  const page = await mount();
  const toggle = page.one('refine-toggle');

  assert.equal(toggle.disabled, true);
  assert.equal(toggle.getAttribute('aria-expanded'), null);
  assert.equal(page.one('refine-expand'), undefined);
});

test('a question above the results folds its answers away on a phone', async () => {
  given({
    wide: false,
    questions: [question({ placement: 'before_results' })],
  });
  const page = await mount();
  const toggle = page.one('refine-toggle');
  const answersHidden = () =>
    Boolean(page.all('[role=group]')[0].closest('.hidden'));

  assert.equal(toggle.getAttribute('aria-expanded'), 'true');
  assert.equal(answersHidden(), false);
  await page.press(toggle);
  assert.equal(toggle.getAttribute('aria-expanded'), 'false');
  assert.equal(answersHidden(), true);
});

test('picks of a several-answer question are sent with Continue', async () => {
  given({ questions: [question({ multi_select: true })] });
  const page = await mount();

  await page.press(page.all('[role=group] button')[0]);
  await page.press(page.all('[role=group] button')[1]);
  assert.equal(named('answer').length, 0);
  await page.press(page.one('refine-continue'));
  assert.deepEqual(named('answer')[0][2], ['A', 'B']);
});
