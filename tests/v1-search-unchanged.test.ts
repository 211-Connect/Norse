import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FilterGroup } from '../src/app/(app)/features/search/components/filter/filter-group';
import { filterView } from '../src/app/(app)/features/search/components/filter/filter-request';
import { MapLegend } from '../src/app/(app)/features/search/components/map-legend';
import { searchRadiusColor } from '../src/app/(app)/shared/components/map/map-shared';

const MAP = 'src/app/(app)/shared/components/map/';
const read = (path: string) => readFileSync(path, 'utf8');

const legend = (v2: boolean) =>
  renderToStaticMarkup(
    createElement(MapLegend, {
      v2,
      rows: { inList: true, other: false, site: false },
      locations: { user: false, search: true },
      searchRadiusMiles: 5,
      isLoadingPins: false,
    }),
  );

const classesOf = (html: string, pattern: RegExp) =>
  html.match(pattern)?.[1].split(' ') ?? [];
const boxClasses = (html: string) =>
  classesOf(html, /^<div[^>]*class="([^"]*)"/);
const listClasses = (html: string) =>
  classesOf(html, /<ul[^>]*class="([^"]*)"/);

test('the desktop legend is open and needs no button, on v2 from xl', () => {
  for (const [v2, from] of [
    [false, 'lg'],
    [true, 'xl'],
  ] as const) {
    assert.ok(listClasses(legend(v2)).includes(`${from}:flex`));
    assert.ok(listClasses(legend(v2)).includes('hidden'));
    assert.match(
      legend(v2),
      new RegExp(`<button[^>]*class="[^"]*\\b${from}:hidden\\b`),
    );
  }
});

test('v1: the legend stays at the top left', () => {
  const box = boxClasses(legend(false));
  assert.ok(box.includes('top-2') && box.includes('flex-col'));
  assert.ok(!box.includes('bottom-2') && !box.includes('flex-col-reverse'));
});

test('v2: the legend sits at the bottom left', () => {
  const box = boxClasses(legend(true));
  assert.ok(box.includes('bottom-2') && box.includes('flex-col-reverse'));
  assert.ok(!box.includes('top-2'));
});

test('the radius circle is yellow on v1 and v2', () => {
  assert.equal(searchRadiusColor(false), '#eab308');
  assert.equal(searchRadiusColor(true), '#eab308');
  assert.match(legend(false), /border-color:#eab308/);
  assert.match(legend(true), /border-color:#eab308/);
  assert.match(
    read(`${MAP}maplibre/map.tsx`),
    /isRadius \? searchRadiusColor\(isV2\) : SEARCH_AREA_COLOR/,
  );
});

test('v1: a pin click or an open card never moves the camera', () => {
  assert.match(
    read(`${MAP}maplibre/map.tsx`),
    /if \(!isV2 \|\| !map \|\| !isMapLoaded/,
  );
});

test('v1: the legend button does not pass its tap to a pin under it', () => {
  assert.match(
    read('src/app/(app)/features/search/components/map-legend.tsx'),
    /if \(v2 && tappedPinUnder\(/,
  );
});

test('v1: a late re-aim of a result only runs when a bar is pinned', () => {
  assert.match(
    read('src/app/(app)/shared/lib/scroll-to-result.ts'),
    /!document\.querySelector\('\[data-pinned\]'\)\s*\)\s*return stop\(\);/,
  );
});

const urlFilters = { languages: ['Spanish'] };
const open = { onUrl: '', filters: { languages: ['Spanish', 'French'] } };

test('v1: a tick shows only once the URL has it, and options lock while pending', () => {
  assert.deepEqual(
    filterView({ v2: false, open, urlFilters, isPending: true }),
    { activeFilters: urlFilters, optionsLocked: true },
  );
});

test('v2: a tick shows at once and options stay usable', () => {
  assert.deepEqual(
    filterView({ v2: true, open, urlFilters, isPending: true }),
    {
      activeFilters: open.filters,
      optionsLocked: false,
    },
  );
});

test('locked options render disabled', () => {
  const render = (disabled: boolean) =>
    renderToStaticMarkup(
      createElement(FilterGroup, {
        idPrefix: 'desktop',
        facetKey: 'languages',
        heading: 'Languages',
        buckets: [{ key: 'French', display: 'French', doc_count: 2 }],
        currentFilters: {},
        onToggle: () => undefined,
        sortMode: 'count',
        disabled,
      }),
    );
  assert.match(render(true), /role="checkbox"[^>]*\sdisabled=""/);
  assert.doesNotMatch(render(false), /disabled=""/);
});
