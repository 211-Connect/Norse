import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

import {
  useLoadMorePages,
  type LoadedPages,
} from '../src/app/(app)/features/search/v2/use-loaded-pages';

const window = new Window();
Object.assign(globalThis, {
  window,
  document: window.document,
  IS_REACT_ACT_ENVIRONMENT: true,
});

const PAGE_TWO = JSON.parse(
  readFileSync(
    'tests/fixtures/api-switch-day/switch-day-answer.default.json',
    'utf8',
  ),
);

async function pagesAfterIncompleteReload(answersBeforeReload: boolean) {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  if (answersBeforeReload) release();
  globalThis.fetch = (async () => {
    await held;
    return Response.json(PAGE_TWO);
  }) as typeof fetch;
  let loaded!: LoadedPages;
  const props = {
    enabled: true,
    params: new URLSearchParams('query=food'),
    currentPage: 1,
    limit: 1,
    total: 2,
    tenantId: 't1',
    language: 'en',
    firstResults: [],
    reloading: false,
    reload: () => undefined,
  };
  const Probe = ({ partial }: { partial: boolean }) => {
    loaded = useLoadMorePages({ ...props, partial });
    return null;
  };
  const client = new QueryClient();
  const root = createRoot(window.document.createElement('div') as never);
  const show = (partial: boolean) =>
    act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(Probe, { partial }),
        ),
      );
    });

  await show(false);
  let loading!: Promise<boolean>;
  await act(async () => {
    loading = loaded.loadThroughForPin(2);
    if (answersBeforeReload) await loading;
  });
  assert.equal(loaded.pages.length, answersBeforeReload ? 1 : 0);
  await show(true);
  await show(false);
  await act(async () => {
    release();
    await loading;
  });
  const pages = loaded.pages.length;

  await act(async () => root.unmount());
  client.clear();
  return pages;
}

test('pages loaded before an incomplete reload do not come back after it', async () => {
  assert.equal(await pagesAfterIncompleteReload(true), 0);
});

test('a page still on its way during an incomplete reload is dropped', async () => {
  assert.equal(await pagesAfterIncompleteReload(false), 0);
});
