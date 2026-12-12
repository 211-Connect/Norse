import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  FilterGroup,
  startsOpen,
} from '../src/app/(app)/features/search/components/filter/filter-group';

const buckets = [
  { key: 'Spanish', display: 'Spanish', doc_count: 4 },
  { key: 'French', display: 'French', doc_count: 2 },
];

const render = (collapsible: boolean, picked: string[] = []) =>
  renderToStaticMarkup(
    createElement(FilterGroup, {
      idPrefix: 'desktop',
      facetKey: 'languages',
      heading: 'Languages',
      buckets,
      currentFilters: { languages: picked },
      onToggle: () => undefined,
      sortMode: 'count',
      collapsible,
    }),
  );

test('startsOpen: only a group with a pick starts open', () => {
  assert.equal(startsOpen(undefined), false);
  assert.equal(startsOpen([]), false);
  assert.equal(startsOpen(['Spanish']), true);
});

test('a collapsible group with no pick renders a closed chevron header', () => {
  const html = render(true);
  assert.match(html, /data-testid="filter-group-toggle"/);
  assert.match(html, /aria-expanded="false"/);
  assert.match(
    html,
    /id="desktop-filter-body-languages"[^>]*class="[^"]*\bhidden\b/,
  );
});

test('a collapsible group with a pick starts open', () => {
  const html = render(true, ['Spanish']);
  assert.match(html, /aria-expanded="true"/);
  assert.doesNotMatch(
    html,
    /id="desktop-filter-body-languages"[^>]*class="[^"]*\bhidden\b/,
  );
});

test('a group that is not collapsible has no toggle and is always open', () => {
  const html = render(false);
  assert.doesNotMatch(html, /filter-group-toggle/);
  assert.doesNotMatch(html, /aria-expanded/);
});
