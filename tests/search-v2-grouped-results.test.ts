import assert from 'node:assert/strict';
import test from 'node:test';

import {
  cardIdOfSite,
  cardIdsByService,
  type SearchPin,
} from '../src/app/(app)/features/search/utils/map-pins';
import {
  buildPinsUrl,
  toSearchPins,
} from '../src/app/(app)/features/search/v2/v2-pins';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2Results } from '../src/app/(app)/features/search/v2/v2-results';

const page = new URLSearchParams('query=food&group_by=service');
const get = (url: string, key: string) => new URL(url).searchParams.get(key);

test('flag on: the v2 search call asks for group_by=service', () => {
  const url = buildV2Url('http://api', page, 't1', { groupV2ByService: true });
  assert.equal(get(url, 'group_by'), 'service');
});

test('flag off, unset or not true: no group_by, and the browser cannot set it', () => {
  for (const search of [
    undefined,
    null,
    {},
    { groupV2ByService: false },
    { groupV2ByService: 'true' },
  ]) {
    assert.equal(
      get(buildV2Url('http://api', page, 't1', search), 'group_by'),
      null,
    );
  }
});

test('the pins call follows the same flag', () => {
  const on = buildPinsUrl('http://api', page, 't1', { groupV2ByService: true });
  const off = buildPinsUrl('http://api', page, 't1', {});
  assert.equal(get(on, 'group_by'), 'service');
  assert.equal(get(off, 'group_by'), null);
});

const hit = (id: string, also?: number, serviceId = 's1') => ({
  _id: id,
  ...(also !== undefined && { also_at_count: also }),
  _source: { service_id: serviceId, name: id, service: { name: id } },
});
const body = (
  grouped_by: 'service' | 'location' | undefined,
  hits: unknown[],
) =>
  ({
    grouped_by,
    search: { hits: { total: { value: hits.length }, hits } },
  }) as never;

test('grouped_by service: the card carries also_at_count and service_id', () => {
  const out = v2Results(body('service', [hit('a', 2), hit('b', 0, 's2')]), []);
  assert.equal(out?.results[0].alsoAtCount, 2);
  assert.equal(out?.results[0].serviceId, 's1');
  assert.equal(out?.results[1].alsoAtCount, undefined);
  assert.equal(out?.results[1].serviceId, 's2');
});

test("grouped_by location or missing: today's results, no new fields", () => {
  for (const grouped of ['location', undefined] as const) {
    const out = v2Results(body(grouped, [hit('a', 3)]), []);
    assert.equal(out?.results[0].alsoAtCount, undefined);
    assert.equal(out?.results[0].serviceId, undefined);
  }
});

test('grouped_by service keeps a server-rendered v1 card and adds the count', () => {
  const v1 = [{ _id: 'a', name: 'A' }] as never;
  const out = v2Results(body('service', [hit('a', 4)]), v1);
  assert.equal(out?.results[0].name, 'A');
  assert.equal(out?.results[0].alsoAtCount, 4);
});

test('pins keep service_id; a pin without it gets no serviceId', () => {
  const pins = toSearchPins({
    pins: [
      {
        id: 'p1',
        service_at_location_id: 'r1',
        service_id: 's1',
        name: 'x',
        physical_address: null,
        coordinates: [1, 2],
      },
      {
        id: 'p2',
        service_at_location_id: 'r2',
        name: 'y',
        physical_address: null,
        coordinates: [3, 4],
      },
    ],
  } as never);
  assert.equal(pins[0].serviceId, 's1');
  assert.equal('serviceId' in pins[1], false);
});

const pin = (id: string, serviceId?: string | null): SearchPin => ({
  id,
  resourceId: id,
  serviceId,
  name: id,
  address: '',
});

test("a pin of another location of a listed service links to that service's card", () => {
  const pagePins = [pin('a', 's1'), pin('b', 's2')];
  const cards = cardIdsByService(pagePins);
  const onPage = new Set(['a', 'b']);
  assert.equal(cardIdOfSite([pin('a2', 's1')], onPage, cards), 'a');
  assert.equal(cardIdOfSite([pin('a', 's1')], onPage, cards), 'a');
  assert.equal(cardIdOfSite([pin('c', 's3')], onPage, cards), null);
});

test('without service ids (flag off or location grouping) no pin links to a card', () => {
  const pagePins = [pin('a'), pin('b', null)];
  const cards = cardIdsByService(pagePins);
  assert.equal(cards.size, 0);
  assert.equal(
    cardIdOfSite([pin('x', 's1')], new Set(['a', 'b']), cards),
    null,
  );
});

test('the +N locations text has en and es plural keys', async () => {
  const { readFileSync } = await import('node:fs');
  for (const locale of ['en', 'es']) {
    const file = JSON.parse(
      readFileSync(`public/locales/${locale}/page-search.json`, 'utf8'),
    );
    assert.match(file.also_at_count_one, /\{\{count\}\}/, locale);
    assert.match(file.also_at_count_other, /\{\{count\}\}/, locale);
  }
});

test('a grouped page with +N locations still fetches the other pins', async () => {
  const { pageHoldsEveryPin } =
    await import('../src/app/(app)/features/search/utils/map-pins');
  assert.equal(pageHoldsEveryPin(2, [{}, {}]), true);
  assert.equal(pageHoldsEveryPin(2, [{}, { alsoAtCount: 3 }]), false);
  assert.equal(pageHoldsEveryPin(5, [{}, {}]), false);
});
