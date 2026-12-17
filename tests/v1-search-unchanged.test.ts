import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FilterGroup } from '../src/app/(app)/features/search/components/filter/filter-group';
import { filterView } from '../src/app/(app)/features/search/components/filter/filter-request';
import { MapLegend } from '../src/app/(app)/features/search/components/map-legend';

const legend = (startsClosed: boolean) =>
  renderToStaticMarkup(
    createElement(MapLegend, {
      startsClosed,
      rows: { inList: true, other: false, site: false },
      locations: { user: false, search: true, shape: 'pin' },
      isLoadingPins: false,
    }),
  );

const listClass = (html: string) =>
  html.match(/<ul[^>]*class="([^"]*)"/)?.[1].split(' ') ?? [];

test('v1: the desktop legend is open and needs no button', () => {
  const html = legend(false);
  assert.ok(listClass(html).includes('lg:flex'));
  assert.match(html, /<button[^>]*class="[^"]*\blg:hidden\b/);
});

test('v2: the legend starts closed at every width', () => {
  const html = legend(true);
  assert.ok(listClass(html).includes('hidden'));
  assert.ok(!listClass(html).includes('lg:flex'));
  assert.doesNotMatch(html, /lg:hidden/);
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
