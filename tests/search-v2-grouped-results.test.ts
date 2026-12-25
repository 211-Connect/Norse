import { urgencyTagOf } from '../src/app/(app)/features/search/v2/v2-contract';
import { isSamePlace } from '../src/app/(app)/features/search/utils/fold-miles';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { FoldToggle } from '../src/app/(app)/features/search/components/fold-toggle';
import { buildV2Url } from '../src/app/(app)/features/search/v2/v2-request';
import { v2Results } from '../src/app/(app)/features/search/v2/v2-results';
import {
  milesFrom,
  searchPointOf,
} from '../src/app/(app)/features/search/utils/fold-miles';

const page = new URLSearchParams('query=food&group_by=location');
const get = (url: string, key: string) => new URL(url).searchParams.get(key);

test('setting on, unset or null: the call asks for group_by=service and never followers_per_service', () => {
  for (const search of [{ groupV2ByService: true }, {}, undefined, null]) {
    const url = buildV2Url('http://api', page, 't1', search);
    assert.equal(get(url, 'group_by'), 'service');
    assert.equal(get(url, 'followers_per_service'), null);
  }
});

test('setting off: the call asks for group_by=location', () => {
  const url = buildV2Url('http://api', page, 't1', { groupV2ByService: false });
  assert.equal(get(url, 'group_by'), 'location');
});

const hit = (id: string, extra: Record<string, unknown> = {}) => ({
  _id: id,
  _source: { name: id, service: { name: id } },
  ...extra,
});
const body = (grouped_by: string | undefined, hits: unknown[]) =>
  ({
    grouped_by,
    search: { hits: { total: { value: hits.length }, hits } },
  }) as never;

test('followers fold under their leader by group_key; hits.total stays the page count basis', () => {
  const out = v2Results(
    body('service', [
      hit('a', { group_key: 'g1', group_size: 3 }),
      hit('a2', { group_key: 'g1', folded: true }),
      hit('a3', { group_key: 'g1', folded: true }),
      hit('b', { group_key: 'g2', group_size: 1 }),
    ]),
    [],
  )!;
  assert.deepEqual(
    out.results.map((r) => r._id),
    ['a', 'b'],
  );
  assert.deepEqual(
    out.results[0].followers?.map((r) => r._id),
    ['a2', 'a3'],
  );
  assert.equal(out.results[1].followers, undefined);
  assert.equal(out.totalResults, 4);
});

test('a follower without its leader on the page stays a card of its own', () => {
  const out = v2Results(
    body('service', [hit('x', { group_key: 'gx', folded: true })]),
    [],
  )!;
  assert.deepEqual(
    out.results.map((r) => r._id),
    ['x'],
  );
});

test('flat response (location grouping): every hit is a card', () => {
  const out = v2Results(body('location', [hit('a'), hit('b')]), [])!;
  assert.equal(out.results.length, 2);
  assert.equal(out.results[0].followers, undefined);
});

test('a server-rendered v1 card keeps its followers', () => {
  const v1 = [{ _id: 'a', name: 'v1' }] as never;
  const out = v2Results(
    body('service', [
      hit('a', { group_key: 'g' }),
      hit('a2', { group_key: 'g', folded: true }),
    ]),
    v1,
  )!;
  assert.equal(out.results[0].name, 'v1');
  assert.equal(out.results[0].followers?.length, 1);
});

test('a v1 card that already carries followers does not collect them twice', () => {
  const v1 = [
    { _id: 'a', name: 'v1', followers: [{ _id: 'a2' }] },
    { _id: 'a2', name: 'f' },
  ] as never;
  const out = v2Results(
    body('service', [
      hit('a', { group_key: 'g' }),
      hit('a2', { group_key: 'g', folded: true }),
    ]),
    v1,
  )!;
  assert.deepEqual(
    out.results[0].followers?.map((r) => r._id),
    ['a2'],
  );
});

test('miles: from a search point to the follower; none without a point or a location', () => {
  const near = { location: { type: 'Point', coordinates: [-122.3, 47.6] } };
  assert.ok((milesFrom([-122.4, 47.6], near as never) ?? -1) > 0);
  assert.equal(milesFrom(null, near as never), undefined);
  assert.equal(milesFrom([-122.4, 47.6], {} as never), undefined);
});

test('search point: the coords param, or none when missing or malformed', () => {
  assert.deepEqual(searchPointOf('-122.3,47.6'), [-122.3, 47.6]);
  for (const bad of [null, undefined, '', '1', 'a,b', '1,', '1,2,3']) {
    assert.equal(searchPointOf(bad), null, String(bad));
  }
});

test('fold text has en and es keys', async () => {
  for (const locale of ['en', 'es']) {
    const file = (
      await import(`../public/locales/${locale}/page-search.json`, {
        with: { type: 'json' },
      })
    ).default;
    assert.match(file.fold_more_locations_other, /\{\{count\}\}/, locale);
    assert.match(file.fold_more_here_other, /\{\{count\}\}/, locale);
    for (const key of ['fold_more_locations', 'fold_more_here']) {
      for (const form of ['one', 'other']) {
        assert.doesNotMatch(
          (file as Record<string, string>)[`${key}_${form}`],
          /servic/i,
          `${locale} ${key}_${form}`,
        );
      }
    }
    assert.ok(file.fold_hide, locale);
  }
});

test('a cut group never adds "and others" to the fold control', () => {
  const out = v2Results(
    body('service', [
      hit('a', { group_key: 'g1', group_size: 4, group_total: 12 }),
      hit('a2', { group_key: 'g1', folded: true }),
    ]),
    [],
  )!;
  assert.equal(out.results[0].followers?.length, 1);
  const html = renderToStaticMarkup(
    createElement(FoldToggle, {
      count: 1,
      open: false,
      listId: 'rows',
      onToggle: () => {},
    }),
  );
  assert.doesNotMatch(html, /and others/);
});

test('only a virtual physical address marks the card virtual', () => {
  const at = (id: string, type: string) =>
    hit(id, {
      _source: { name: id, location: { physical_address: { type } } },
    });
  const out = v2Results(
    body('service', [at('v', 'virtual'), at('p', 'physical')]),
    [],
  )!;
  assert.equal(out.results[0].virtual, true);
  assert.equal(out.results[1].virtual, undefined);
});

test('fold control counts other locations, then "Hide" when open', () => {
  const render = (open: boolean, samePlace?: boolean) =>
    renderToStaticMarkup(
      createElement(FoldToggle, {
        count: 3,
        open,
        listId: 'rows',
        onToggle: () => {},
        samePlace,
      }),
    );
  assert.match(render(false), />Plus \S+ more locations</);
  assert.match(render(false, true), />\+\S+ more locations at this place</);
  assert.match(render(true), />Hide</);
});

test('folded rows are at the same place only when every address matches', () => {
  assert.equal(isSamePlace('1 Main St', [{ address: '1 Main St' }]), true);
  assert.equal(
    isSamePlace('1 Main St', [{ address: '1 Main St' }, { address: '2 Oak' }]),
    false,
  );
  assert.equal(isSamePlace(undefined, [{ address: undefined }]), false);
});

test('only an answered urgency level gets a tag', () => {
  assert.equal(urgencyTagOf('U-1'), 'Needed today');
  for (const none of ['U-0', 'U-X', null, undefined, 'junk']) {
    assert.equal(urgencyTagOf(none), undefined, String(none));
  }
});

test('a cut leader with no followers on the page adds no locations note', async () => {
  registerHooks({
    resolve: (specifier, context, nextResolve) =>
      specifier === 'next/font/google'
        ? {
            url: 'data:text/javascript,export const Open_Sans = () => ({})',
            shortCircuit: true,
          }
        : nextResolve(specifier, context),
  });
  const { FoldLocations } =
    await import('../src/app/(app)/features/search/components/fold-locations');
  assert.equal(
    renderToStaticMarkup(
      createElement(FoldLocations, {
        followers: [],
        children: () => null,
      }),
    ),
    '',
  );
});
