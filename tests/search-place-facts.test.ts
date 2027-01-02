import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Window } from 'happy-dom';
import { createStore, Provider } from 'jotai';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';

import { useTrackV2Search } from '../src/app/(app)/features/search/v2/use-track-v2-search';
import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import { searchAtom } from '../src/app/(app)/shared/store/search';

const COORDINATES = [-122.3321, 47.6062];
const GEOCODE = {
  coordinates: COORDINATES,
  place: 'Seattle',
  postcode: '98104',
  district: 'King County',
};

async function recordedFor(search: Record<string, unknown>) {
  const window = new Window();
  const events: Record<string, string>[] = [];
  Object.assign(window, {
    umami: {
      track: (_event: string, payload: Record<string, string>) =>
        events.push(payload),
    },
  });
  Object.assign(globalThis, {
    window,
    document: window.document,
    IS_REACT_ACT_ENVIRONMENT: true,
  });

  const store = createStore();
  store.set(searchAtom, (previous) => ({ ...previous, ...search }));
  const client = new QueryClient();
  client.setQueryData(['v2-search', 'tenant-1', 'en', 'query=food'], {
    search: { hits: { hits: [] } },
    clarification: { questions: [] },
  });

  let track: ReturnType<typeof useTrackV2Search> | undefined;
  function Probe() {
    track = useTrackV2Search();
    return null;
  }
  const root = createRoot(
    window.document.createElement('div') as unknown as Element,
  );
  await act(async () =>
    root.render(
      createElement(
        appConfigContext.Provider,
        {
          value: { tenantId: 'tenant-1', search: {} },
        } as never,
        createElement(
          QueryClientProvider,
          { client },
          createElement(Provider, { store }, createElement(Probe)),
        ),
      ),
    ),
  );
  await track!({ query: 'food' });
  await new Promise((resolve) => setTimeout(resolve, 20));
  await act(async () => root.unmount());
  client.clear();
  return events.at(-1)!;
}

const facts = (event: Record<string, string>) => [
  event.searchMode,
  event.searchRegionId,
  event.searchRadius,
  event.searchCity,
  event.searchCounty,
];

test('a 15-mile address search records its radius and picked place', async () => {
  const event = await recordedFor({
    searchCoordinates: COORDINATES,
    searchLocationGeocode: GEOCODE,
    searchDistance: '15',
    searchRegion: '',
  });
  assert.deepEqual(facts(event), [
    'radius',
    '',
    '15',
    'Seattle',
    'King County',
  ]);
});

test('a county search records its area', async () => {
  const event = await recordedFor({
    searchCoordinates: COORDINATES,
    searchLocationGeocode: GEOCODE,
    searchDistance: '',
    searchRegion: 'county:53033',
  });
  assert.deepEqual(facts(event), [
    'area',
    'county:53033',
    '0',
    '',
    'King County',
  ]);
});

test('no caller chooses which place facts an event records', () => {
  const root = new URL('../src/app/', import.meta.url);
  const callers = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .filter((file) =>
      /buildSearchLocationPayload\(/.test(
        readFileSync(new URL(file, root), 'utf8'),
      ),
    )
    .map((file) => file.split('/').at(-1))
    .sort();
  assert.deepEqual(callers, [
    'results-events.tsx',
    'search-location-meta.ts',
    'use-search-location-payload.ts',
  ]);
});
