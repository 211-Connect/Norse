import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, test } from 'node:test';

import { QueryClient } from '@tanstack/react-query';

import { watchEmergency } from '../src/app/(app)/features/search/v2/emergency-watch';
import { trackV2Search } from '../src/app/(app)/features/search/v2/track-v2-search';
import {
  forgetUrgencyMarks,
  isForeignUrgency,
  markUrgency,
} from '../src/app/(app)/features/search/v2/urgency-marks';
import { fetchV2Server } from '../src/app/(app)/features/search/v2/v2-server';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import {
  v2QueryText,
  withAppLabel,
} from '../src/app/(app)/features/search/utils/v2-query-text';
import { renderBusyPage } from '../src/lib/load-shed/busy-page';
import {
  emergencyLineHotlines,
  hotlineText,
  translatedHotline,
} from '../src/utils/emergency-hotlines';

const SRC = new URL('../src/app/(app)/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SRC), 'utf8');
const locale = (lang: string, file: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../public/locales/${lang}/${file}.json`, import.meta.url),
      'utf8',
    ),
  );
const keys = (value: object, prefix = ''): string[] =>
  Object.entries(value).flatMap(([key, v]) =>
    v && typeof v === 'object'
      ? keys(v, `${prefix}${key}.`)
      : [`${prefix}${key}`],
  );

const globals = globalThis as { window?: unknown };
let storage: Map<string, string>;
beforeEach(() => {
  storage = new Map();
  forgetUrgencyMarks();
  globals.window = {
    sessionStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => storage.set(k, v),
    },
  };
});
afterEach(() => {
  delete globals.window;
});

test('U1: popup and inline danger answers wrap and grow', () => {
  const popup = read('features/search/components/search-follow-up.tsx');
  assert.match(popup, /const POPUP_BUTTON =\s+'[^']*whitespace-normal/);
  assert.match(popup, /const POPUP_BUTTON =\s+'[^']*h-auto/);
  const box = read('features/search/components/emergency-box.tsx');
  assert.match(box, /'h-auto min-h-11 min-w-0 [^']*whitespace-normal/);
  assert.match(box, /'col-span-2 h-auto [^']*whitespace-normal/);
});

test('U4 and F14: the first popup step offers the 911 and 988 calls', () => {
  const popup = read('features/search/components/search-follow-up.tsx');
  assert.match(popup, /const ALWAYS_OFFERED = \['911', '988'\]/);
  assert.match(popup, /mode === 'ask' && \(\s+<PopupCalls[\s\S]{0,120}compact/);
});

test('F1: the busy page of a v2 tenant has 911, 988 and the tenant numbers', () => {
  const html = renderBusyPage({
    v2: true,
    name: 'Help <b>',
    hotlines: [{ label: 'Local crisis', number: '315-555-0100' }],
    contactNumber: '211',
  });
  for (const href of ['tel:911', 'tel:988', 'tel:+13155550100', 'tel:211']) {
    assert.ok(html.includes(`href="${href}"`), href);
  }
  assert.ok(html.includes('Help &lt;b&gt;: 211'));
  assert.ok(!html.includes('911: 911'));
});

test('F1: a v1 or unknown tenant keeps the busy page without call links', () => {
  for (const tenant of [undefined, { v2: false, contactNumber: '211' }]) {
    assert.ok(!renderBusyPage(tenant).includes('tel:'));
  }
});

test('F3: an urgency answer is foreign until this tab writes it', () => {
  assert.equal(isForeignUrgency('i want to die', 'U-1'), true);
  markUrgency('i want to die', 'U-1');
  assert.equal(isForeignUrgency('i want to die', 'U-1'), false);
  assert.equal(isForeignUrgency('i want to die', 'U-2'), true);
  assert.equal(isForeignUrgency('another search', 'U-1'), true);
  forgetUrgencyMarks();
  assert.equal(isForeignUrgency('i want to die', 'U-1'), false);
  for (const value of [null, 'U-0', 'U-X']) {
    assert.equal(isForeignUrgency('q', value), false);
  }
});

test('F3: the stored mark holds no query text, and blocked storage still works', () => {
  markUrgency('i want to die', 'U-1');
  assert.ok(![...storage.values()].join().includes('die'));
  globals.window = {
    get sessionStorage(): never {
      throw new Error('blocked');
    },
  };
  assert.equal(isForeignUrgency('q', 'U-2'), true);
  markUrgency('q', 'U-2');
  assert.equal(isForeignUrgency('q', 'U-2'), false);
});

test('F3: the app marks its own answers and both popup callers ignore a foreign one', () => {
  const hook = read('features/search/v2/use-v2-search.ts');
  assert.equal(hook.match(/rememberAnswer\(changes, next\)/g)?.length, 2);
  assert.match(hook, /own\.delete\('urgency'\)/);
  for (const path of [
    'features/search/components/search-follow-up.tsx',
    'shared/components/search/search-guide.tsx',
  ]) {
    assert.match(read(path), /foreignUrgency \? asked\.filter/);
  }
});

const forwarded = (query: string) =>
  new URL(buildV2Url('http://api', new URLSearchParams(query), 't1'))
    .searchParams;

test('F4: bad URL values are dropped or clamped before Norse-API', () => {
  const bad = forwarded(
    'query=food&distance=abc&sort=bogus&urgency=U-9&clarify=x&page=0&limit=0&coords=999,999',
  );
  for (const key of [
    'distance',
    'sort',
    'urgency',
    'clarify',
    'page',
    'limit',
    'coords',
  ]) {
    assert.equal(bad.get(key), null, key);
  }
  assert.equal(bad.get('query'), 'food');
  for (const coords of ['abc', '1,2,3', '1,', '-76,91']) {
    assert.equal(forwarded(`coords=${coords}`).get('coords'), null, coords);
  }
  assert.equal(forwarded('limit=10000').get('limit'), '300');
  assert.equal(forwarded('page=999999').get('page'), '400');
  assert.equal(forwarded('page=999&limit=100').get('page'), '100');
});

test('F4: good URL values pass unchanged', () => {
  const query =
    'distance=99999&sort=organization&urgency=U-X&clarify=never&page=3&limit=25&coords=-76.1,43.0';
  const out = forwarded(query);
  for (const [key, value] of new URLSearchParams(query)) {
    assert.equal(out.get(key), value, key);
  }
});

test('F9: the server seed rejects a body without clarification', async () => {
  const source = read('features/search/v2/v2-server.ts');
  assert.match(source, /isV2Body\(body\) \? body : null/);
  assert.equal(typeof fetchV2Server, 'function');
});

test('F10: query_label shows only for a taxonomy link or an empty query', () => {
  const text = (q: string) => v2QueryText(new URLSearchParams(q));
  assert.equal(
    text('query=i want to die&query_label=pizza coupons'),
    'i want to die',
  );
  assert.equal(
    text('query=BD-1800&query_label=Food&query_type=taxonomy'),
    'Food',
  );
  assert.equal(text('query_label=Food'), 'Food');
  const spoof = { query: 'die', queryType: 'text', queryLabel: 'pizza' };
  assert.equal(withAppLabel(spoof, true).queryLabel, undefined);
  assert.equal(withAppLabel(spoof, false).queryLabel, 'pizza');
});

test('F13: a label that names its number is not repeated', () => {
  assert.equal(
    hotlineText({ label: 'Emergency: call 911', number: '911' }),
    'Emergency: call 911',
  );
  assert.equal(
    hotlineText({ label: 'Crisis line', number: '988' }),
    'Crisis line: 988',
  );
});

test('F5: Spanish has every English search key and the default hotline labels', () => {
  const es = new Set(keys(locale('es', 'page-search')));
  assert.deepEqual(
    keys(locale('en', 'page-search')).filter((key) => !es.has(key)),
    [],
  );
  const common = locale('es', 'common');
  const english = locale('en', 'common');
  for (const key of Object.keys(english).filter((k) => k.startsWith('v2_'))) {
    assert.ok(common[key], key);
  }
  const labels = emergencyLineHotlines().map(
    (line) => translatedHotline(line, (key) => common[key]).label,
  );
  assert.deepEqual(labels, ['Emergencia: llame al 911', 'Línea de crisis']);
});

test('crisis chips: the API default hotline labels are Spanish on es and unchanged on en', () => {
  const fromApi = [
    { label: 'Crisis line', number: '988' },
    { label: 'Emergency', number: '911' },
  ];
  const chips = (lang: string) =>
    emergencyLineHotlines(fromApi).map((line) =>
      hotlineText(
        translatedHotline(
          line,
          (key, fallback) => locale(lang, 'common')[key] ?? fallback,
        ),
      ),
    );
  assert.deepEqual(chips('es'), ['Línea de crisis: 988', 'Emergencia: 911']);
  assert.deepEqual(chips('en'), ['Crisis line: 988', 'Emergency: 911']);
  assert.deepEqual(chips('fr'), ['Crisis line: 988', 'Emergency: 911']);
});

test('guide: a failed call offers Try again; a loading search shows no old danger question', () => {
  const guide = read('shared/components/search/search-guide.tsx');
  assert.match(guide, /data-testid="guide-retry"[\s\S]{0,120}refetch\(\)/);
  assert.match(guide, /soft && !isPlaceholderData \? card : undefined/);
  assert.match(
    read('features/search/components/search-follow-up.tsx'),
    /soft && !isPlaceholderData \? question : undefined/,
  );
});

const tracked = async (
  emergency: { fired: boolean; popup: boolean } | null,
) => {
  const events: Array<[Record<string, string>, string | undefined]> = [];
  await trackV2Search(
    {
      query: 'i want to die',
      queryLabel: 'i want to die',
      searchEngine: 'classic',
      tenantId: 't1',
      sessionId: 's1',
      locationPayload: Promise.resolve({ searchCity: 'Syracuse' }),
      emergency: Promise.resolve(emergency),
    },
    (_type, data, sessionId) => events.push([data, sessionId]),
  );
  return events;
};

test('F15: a crisis search sends the text and popup flag, no session id or location', async () => {
  for (const [state, flag] of [
    [{ fired: true, popup: true }, 'true'],
    [{ fired: true, popup: false }, 'false'],
    [null, 'unknown'],
  ] as const) {
    assert.deepEqual(await tracked(state), [
      [
        {
          query: 'i want to die',
          queryLabel: 'i want to die',
          tenantId: 't1',
          emergency_popup: flag,
        },
        undefined,
      ],
    ]);
  }
});

test('F15: a calm search keeps session id and location', async () => {
  const [[data, sessionId]] = await tracked({ fired: false, popup: false });
  assert.equal(data.searchCity, 'Syracuse');
  assert.equal(sessionId, 's1');
});

const body = (types: string[]) => ({
  search: { hits: { hits: [] } },
  clarification: {
    questions: types.map((type) => ({ id: type, type, options: [] })),
  },
});

test('F15: the watcher reads the emergency state from the v2 answer for that query', async () => {
  const client = new QueryClient();
  const waiting = watchEmergency(client, 't1', 'die', 1000);
  client.setQueryData(['v2-search', 't1', 'en', 'query=food'], body([]));
  client.setQueryData(
    ['v2-search', 't1', 'en', 'query=die&urgency=U-1'],
    body([]),
  );
  client.setQueryData(
    ['v2-search', 't1', 'en', 'query=die'],
    body(['emergency']),
  );
  assert.equal((await waiting)?.fired, true);
  assert.equal((await watchEmergency(client, 't1', 'die', 10))?.fired, true);
  assert.equal(await watchEmergency(client, 't1', 'unanswered', 10), null);
  client.clear();
});

test('F15: the results events of a crisis search carry no session id or location', () => {
  const events = read('features/search/components/results-events.tsx');
  assert.match(events, /crisis\s+\? \{\}\s+: await buildSearchLocationPayload/);
  assert.match(events, /createCrisisResultsEvent\(query, totalResults\)/);
  assert.match(
    read('features/search/components/v2-results-bridge.tsx'),
    /crisis=\{/,
  );
});

test('F15: dialog, guide and inline-box submits use the crisis-aware tracker on v2', () => {
  for (const hook of ['useNavigateAiSearch', 'useNavigateClassicSearch']) {
    assert.match(
      read(`features/search/hooks/${hook}.ts`),
      /if \(appConfig\.featureFlags\.enableV2Api\) \{\s+void trackV2\(\{[\s\S]{0,240}\} else \{\s+void locationPayload\.then\(/,
    );
  }
});

test('F15: the submit event keeps its v1 name and drops location on a crisis', async () => {
  const names: Array<string | undefined> = [];
  await trackV2Search(
    {
      query: 'i want to die',
      queryLabel: '',
      eventType: 'hybrid',
      searchEngine: 'classic',
      locationPayload: Promise.resolve({ searchCity: 'Syracuse' }),
      emergency: Promise.resolve({ fired: true, popup: true }),
    },
    (type, data) => names.push(type, data.searchCity),
  );
  assert.deepEqual(names, ['hybrid', undefined]);
});

test('popup content taller than the screen stays reachable', () => {
  assert.match(
    read('features/search/components/search-follow-up.tsx'),
    /\[justify-content:safe_center\]/,
  );
});
