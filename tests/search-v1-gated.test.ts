import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  showsSort,
  sortLabel,
  sortOptionValues,
} from '../src/app/(app)/features/search/utils/sort-options';

const APP = 'src/app/(app)/';
const read = (path: string) => readFileSync(`${APP}${path}`, 'utf8');

test('row 8, search-bar.tsx: the hook split changes nothing for v1 (no maxWords, same options)', () => {
  const s = read('shared/components/search/search-bar.tsx');
  assert.match(s, /export function useSearchBarOptions/);
  assert.match(
    s,
    /const \{ options, isLoading \} = useSearchBarOptions\(searchTerm, \{\s*pickedLabel,\s*\}\);/,
  );
  assert.doesNotMatch(
    s.slice(s.indexOf('export function SearchBar(')),
    /maxWords/,
  );
});

test('row 16, sort-select.tsx + sort-options.ts: v1 keeps labels, order, hybrid rule and the 180px trigger', () => {
  assert.equal(showsSort({ queryType: 'hybrid', isV2: false }), false);
  assert.equal(showsSort({ queryType: 'keyword', isV2: false }), true);
  assert.deepEqual(
    sortOptionValues({
      isV2: false,
      showServiceName: true,
      hasCoordinates: true,
    }),
    ['relevance', 'name', 'organization', 'distance'],
  );
  assert.deepEqual(
    sortOptionValues({
      isV2: false,
      showServiceName: false,
      hasCoordinates: false,
    }),
    ['relevance', 'name'],
  );
  assert.equal(sortLabel('relevance', false), 'Most Relevant');
  assert.equal(sortLabel('name', false), 'Resource Name');
  assert.equal(sortLabel('organization', false), 'Provider Name');
  assert.equal(sortLabel('distance', false), 'Nearest First');
  const s = read('features/search/components/sort-select.tsx');
  assert.match(s, /: 'w-\[180px\]'/);
  assert.match(s, /isV2 \? 'sort\.v2_options' : 'sort\.options'/);
});

test('v1 and v2 tenants dial and text: no no-dial switch is left (Lucas 2026-11-23)', () => {
  assert.doesNotMatch(read('shared/components/sms-button.tsx'), /noDial/);
  assert.doesNotMatch(read('shared/utils/phone.ts'), /noDial/);
});

test('results-section.tsx: v1 keeps Print, Share and its classes; v2 parts load only through next/dynamic', () => {
  const s = read('features/search/components/results-section.tsx');
  assert.match(s, /const v2 = appConfig\.featureFlags\.enableV2Api;/);
  assert.match(s, /v2 &&\s*'[^']*\blg:scroll-visible lg:h-full/);
  assert.match(s, /\{!failed && v2 && <ResultsToolbarV2 tools=\{tools\} \/>\}/);
  assert.match(s, /const toolVariant = v2 \? 'icon-below-md' : undefined;/);
  assert.match(s, /\{!failed && !v2 && \(/);
  assert.match(s, /\{!v2 && showSort && <SortSelect \/>\}/);
  assert.match(s, /<DirectoryPrintControl/);
  assert.match(s, /<ShareButton/);
  assert.doesNotMatch(s, /from '\.\/results-sort-v2'/);
  const toolbar = read('features/search/components/results-toolbar-v2.tsx');
  assert.match(toolbar, /dynamic\(\(\) =>\s*import\('\.\/results-sort-v2'\)/);
  const hook = read('features/search/v2/use-v2-search.ts');
  assert.match(hook, /const query = v2On \? urlQuery : '';/);
});

test('results-pagination.tsx: the pager hides for a v2 search, not for every flag-on search', () => {
  const s = read('features/search/components/results-pagination.tsx');
  assert.match(s, /const isV2 = useIsV2\(\);\s*if \(isV2\) \{/);
  assert.doesNotMatch(s, /if \(appConfig\.featureFlags\.enableV2Api\) \{/);
});
