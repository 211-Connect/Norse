import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { QueryClient } from '@tanstack/react-query';

import {
  blocksResultsWithoutLocation,
  hasSavedLocation,
} from '../src/app/(app)/features/search/v2/guide-rules';
import {
  V2_QUERY_RETRIES,
  v2SearchQueryOptions,
} from '../src/app/(app)/features/search/v2/use-v2-search';
import {
  goesAboveResults,
  BLOCKING_OPTION_LIMIT,
  questionSlotOf,
} from '../src/app/(app)/features/search/v2/v2-contract';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHARED_SEARCH = path.join(ROOT, 'src/app/(app)/shared/components/search');
const V2_MODULES =
  /from ['"][^'"]*(search-guide|search-inline-box|search-follow-up|use-v2-search)['"]/;
const V2_ONLY_FILES = new Set([
  'search-guide.tsx',
  'search-inline-box.tsx',
  'search-need-form.tsx',
]);

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? filesUnder(full) : [full];
  });
}

function staticImportLines(source: string): string[] {
  return source
    .split('\n')
    .filter((line) => /^\s*(import|\} from|export .* from)/.test(line))
    .filter((line) => V2_MODULES.test(line));
}

test('F5: a failing v2 query calls fetch twice (one retry) and never calls v1', async () => {
  const calls: string[] = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calls.push(String(input));
    throw new Error('network down');
  }) as typeof fetch;
  try {
    const client = new QueryClient();
    const options = v2SearchQueryOptions({
      tenantId: 'tenant-a',
      locale: 'en',
      callString: 'query=food',
      limit: 25,
      enabled: true,
    });
    await assert.rejects(client.fetchQuery({ ...options, retryDelay: 0 }));
    assert.equal(V2_QUERY_RETRIES, 1);
    assert.equal(calls.length, 2);
    assert.ok(calls.every((url) => url.includes('v2-search')));
    assert.equal(
      calls.filter((url) => /\/api\/search(\?|$)/.test(url)).length,
      0,
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

test('F13: v1 shared search files import no v2 module statically', () => {
  const offenders = filesUnder(SHARED_SEARCH)
    .filter((file) => !V2_ONLY_FILES.has(path.basename(file)))
    .filter((file) => /\.tsx?$/.test(file))
    .flatMap((file) =>
      staticImportLines(readFileSync(file, 'utf8')).map(
        (line) => `${path.relative(ROOT, file)}: ${line.trim()}`,
      ),
    );
  assert.deepEqual(offenders, []);
});

test('F13: the layout loads the guide and inline box only through next/dynamic behind the v2 flag', () => {
  const source = readFileSync(
    path.join(SHARED_SEARCH, 'main-search-layout/main-search-layout.tsx'),
    'utf8',
  );
  assert.match(source, /dynamic\(\(\) => v2Loaders\.guide\(\)/);
  assert.match(source, /dynamic\(\(\) => v2Loaders\.inlineBox\(\)\)/);
  assert.match(source, /if \(v2 && inlineSearch\)/);
  assert.match(source, /\{v2 && dialogOpened && \(\s*<SearchGuide/);
  assert.match(source, /\{!v2 && \(\s*<SearchDialog/);
});

test('F15a: results need a location only when the tenant requires one', () => {
  assert.equal(
    blocksResultsWithoutLocation({ requireLocation: true, hasLocation: false }),
    true,
  );
  assert.equal(
    blocksResultsWithoutLocation({ requireLocation: true, hasLocation: true }),
    false,
  );
  assert.equal(
    blocksResultsWithoutLocation({
      requireLocation: false,
      hasLocation: false,
    }),
    false,
  );
});

test('F15a: the guide and the inline box both apply the location rule', () => {
  for (const file of ['search-guide.tsx', 'search-inline-box.tsx']) {
    const source = readFileSync(path.join(SHARED_SEARCH, file), 'utf8');
    assert.match(source, /blocksResultsWithoutLocation\(/, file);
  }
});

test('F15a: the inline box blocks results when a required location is missing', () => {
  const hasLocation = (urlLocation: string | null) =>
    hasSavedLocation({
      urlLocation,
      urlCoords: null,
      searchLocation: null,
      searchCoordinates: null,
      searchRegion: null,
    });
  assert.equal(
    blocksResultsWithoutLocation({
      requireLocation: true,
      hasLocation: hasLocation(null),
    }),
    true,
  );
  assert.equal(
    blocksResultsWithoutLocation({
      requireLocation: true,
      hasLocation: hasLocation('Syracuse'),
    }),
    false,
  );
});

test('F13: the home page body, hero and header import no v2 module statically', () => {
  const files = [
    'src/app/(app)/features/home/components/home-page-body.tsx',
    'src/app/(app)/features/home/components/hero-section.tsx',
    'src/app/(app)/shared/components/header.tsx',
  ];
  const v2Import =
    /from ['"][^'"]*(search\/v2\/|search-guide|search-inline-box|search-follow-up|use-v2-search|search-landing)[^'"]*['"]/;
  const offenders = files.flatMap((file) =>
    readFileSync(path.join(ROOT, file), 'utf8')
      .split('\n')
      .filter((line) => v2Import.test(line))
      .map((line) => `${file}: ${line.trim()}`),
  );
  assert.deepEqual(offenders, []);
});

const RESULTS_COMPONENTS = path.join(
  ROOT,
  'src/app/(app)/features/search/components',
);
const V2_RESULTS_MODULES =
  /from ['"][^'"]*(search-follow-up|use-v2-search|v2-results-bridge|render-results-v2|results-sort-v2|search-page-shell-v2|filter-panel-v2|results-view-toggle|results-place-step|v2-seed|v2-server)['"]/;

test('F13 (results): shared v1 results components import v2 parts only through next/dynamic', () => {
  const files = [
    'results-section.tsx',
    'search-page-shell.tsx',
    'render-results.tsx',
    'sort-select.tsx',
    'filter/filter-panel.tsx',
  ];
  for (const file of files) {
    const source = readFileSync(path.join(RESULTS_COMPONENTS, file), 'utf8');
    const offenders = source
      .split('\n')
      .filter((line) => /^\s*(import|\} from|export .* from)/.test(line))
      .filter((line) => V2_RESULTS_MODULES.test(line));
    assert.deepEqual(offenders, [], file);
  }
  const expectations: [string, RegExp][] = [
    [
      'results-toolbar-v2.tsx',
      /dynamic\(\(\) =>\s*import\('\.\/results-sort-v2'\)/,
    ],
    [
      'search-page-shell.tsx',
      /dynamic\(\(\) =>\s*import\('\.\/search-page-shell-v2'\)/,
    ],
    [
      'render-results.tsx',
      /dynamic\(\(\) =>\s*import\('\.\/render-results-v2'\)/,
    ],
    [
      'filter/filter-panel.tsx',
      /dynamic\(\(\) =>\s*import\('\.\/filter-panel-v2'\)/,
    ],
  ];
  for (const [file, pattern] of expectations) {
    assert.match(
      readFileSync(path.join(RESULTS_COMPONENTS, file), 'utf8'),
      pattern,
      file,
    );
  }
});

const slot = (over: Partial<Parameters<typeof questionSlotOf>[0]>) =>
  questionSlotOf({
    blocking: true,
    crisisPrompt: false,
    scrolledPast: false,
    wide: true,
    ...over,
  });

test('a blocking question sits above the results until scrolled past', () => {
  assert.equal(slot({}), 'above');
  assert.equal(slot({ scrolledPast: true }), 'side');
});

test('a beside question and a phone use the side slot', () => {
  assert.equal(slot({ blocking: false }), 'side');
  assert.equal(slot({ wide: false }), 'side');
  assert.equal(slot({ wide: undefined }), 'side');
});

test('the crisis prompt stays above on wide screens, even scrolled past', () => {
  assert.equal(
    slot({ blocking: false, crisisPrompt: true, scrolledPast: true }),
    'above',
  );
});

test('a blocking question shows 3 options before Show more', () => {
  assert.equal(BLOCKING_OPTION_LIMIT, 3);
});

test('a before_results need question goes above the results, except in a crisis', () => {
  const need = { type: 'need', placement: 'before_results' } as const;
  assert.equal(goesAboveResults(need, false), true);
  assert.equal(goesAboveResults(need, true), false);
  assert.equal(
    goesAboveResults({ type: 'need', placement: 'with_results' }, false),
    false,
  );
});

test('an urgency question goes where the API places it', () => {
  const beside = { type: 'urgency', placement: 'with_results' } as const;
  assert.equal(goesAboveResults(beside, false), false);
  assert.equal(goesAboveResults(beside, true), false);
  const before = { type: 'urgency', placement: 'before_results' } as const;
  assert.equal(goesAboveResults(before, false), true);
  assert.equal(goesAboveResults(before, true), false);
});

test('an emergency question stays above the results, crisis or not', () => {
  const emergency = { type: 'emergency', placement: 'popup' } as const;
  assert.equal(goesAboveResults(emergency, false), true);
  assert.equal(goesAboveResults(emergency, true), true);
});
