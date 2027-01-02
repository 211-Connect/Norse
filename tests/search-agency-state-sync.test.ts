import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { createStore, Provider } from 'jotai';

const { SearchStateSync } =
  await import('../src/app/(app)/shared/components/search-state-sync');
const { appConfigContext } =
  await import('../src/app/(app)/shared/context/app-config-context');
const { searchAtom, DEFAULT_SEARCH_STATE, organizationIdAfterText } =
  await import('../src/app/(app)/shared/store/search');

function syncedSearch(search: Record<string, string>) {
  const store = createStore();
  const appConfig = { featureFlags: { enableV2Api: false }, search: {} };
  renderToString(
    createElement(
      appConfigContext.Provider,
      { value: appConfig as never },
      createElement(
        Provider,
        { store },
        createElement(SearchStateSync, { cookies: {}, search }),
      ),
    ),
  );
  return store.get(searchAtom);
}

test('the search box keeps the agency picked in the address', () => {
  const state = syncedSearch({
    queryLabel: 'Salvation Army - Everett',
    organizationId: '098169ec-8e1e-5241-a5c8-7f8c5759746e',
  });

  assert.equal(state.organizationId, '098169ec-8e1e-5241-a5c8-7f8c5759746e');
  assert.equal(state.searchTerm, 'Salvation Army - Everett');
  assert.equal(state.query, '');
});

test('the agency goes only when the search text changes', () => {
  const picked = {
    ...DEFAULT_SEARCH_STATE,
    searchTerm: 'Salvation Army - Everett',
    organizationId: 'agency-id',
  };

  assert.equal(organizationIdAfterText(picked, picked.searchTerm), 'agency-id');
  assert.equal(organizationIdAfterText(picked, 'food'), '');
  assert.equal(organizationIdAfterText(picked, ''), '');
});

test('a picked suggestion sets its own agency, whatever the text was', () => {
  assert.equal(
    organizationIdAfterText(DEFAULT_SEARCH_STATE, 'Harvest', 'agency-id'),
    'agency-id',
  );
  const picked = {
    ...DEFAULT_SEARCH_STATE,
    searchTerm: 'Harvest',
    organizationId: 'agency-id',
  };
  assert.equal(organizationIdAfterText(picked, 'Harvest', ''), '');
});
