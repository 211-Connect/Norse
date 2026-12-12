import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { ResultType } from '../src/app/(app)/shared/store/results';
import {
  hitToResult,
  weakMatchText,
  nearbyNote,
  resultsNoteOf,
  nonCrisisCount,
  weakNoteWithHits,
  v2Results,
  v2CallFailed,
  v2ResultsPending,
  needLabelsOf,
} from '../src/app/(app)/features/search/v2/v2-results';
import type { V2Response } from '../src/app/(app)/features/search/v2/v2-contract';

const response = (
  ids: string[],
  total: number | { value: number } = ids.length,
): V2Response =>
  ({
    search: {
      hits: {
        total,
        hits: ids.map((id) => ({
          _id: id,
          _source: {
            service_at_location_id: `sal-${id}`,
            name: `Place ${id}`,
            phone: '555-0100',
            url: 'example.org',
            service: { name: `Service ${id}`, summary: 'Hot meals' },
            location: {
              name: 'Hall',
              physical_address: {
                address_1: '1 Main St',
                city: 'Bellingham',
                state_province: 'WA',
                postal_code: '98225',
              },
            },
          },
        })),
      },
    },
  }) as unknown as V2Response;

test('hitToResult maps a v2 hit like the v1 card data and leaves out missing fields', () => {
  const r = hitToResult(response(['a']).search.hits.hits[0]);
  assert.equal(r._id, 'a');
  assert.equal(r.id, 'sal-a');
  assert.equal(r.serviceName, 'Service a');
  assert.equal(r.website, 'https://example.org');
  assert.match(r.address, /1 Main St/);
  assert.equal('alert' in r, false);
});

test('v2Results is null until the v2 answer is here, so the v1 cards stay', () => {
  assert.equal(v2Results(undefined, []), null);
  assert.equal(v2Results(null, []), null);
});

test('v2Results takes the server order and the v2 total; services outside the area drop out of the list', () => {
  const v1 = [
    { _id: 'far', name: 'Far away' },
    { _id: 'b', name: 'V1 B', facets: [{ key: 'x' }] },
  ] as unknown as ResultType[];
  const out = v2Results(response(['a', 'b'], { value: 7 }), v1)!;
  assert.deepEqual(
    out.results.map((r) => r._id),
    ['a', 'b'],
  );
  assert.equal(out.totalResults, 7);
  assert.equal(out.results[1].name, 'V1 B');
  assert.equal(
    out.results.some((r) => r._id === 'far'),
    false,
  );
});

test('v2Results with no hits is an empty list, not the v1 list', () => {
  const out = v2Results(response([], 0), [
    { _id: 'far' },
  ] as unknown as ResultType[])!;
  assert.deepEqual(out.results, []);
  assert.equal(out.totalResults, 0);
});

test('a v2-only hit gets translated facets from the response facet list', () => {
  const data = {
    search: {
      hits: {
        total: 1,
        hits: [
          { _id: 'a', _source: { name: 'A', facets: { lang: ['Spanish'] } } },
        ],
      },
    },
    facets: [
      {
        key: 'lang',
        name: { en: 'Language', locale: 'Idioma' },
        values: [],
      },
    ],
  } as unknown as V2Response;
  const out = v2Results(data, [], 'es');
  const facets = (out?.results[0] as any).facets;
  assert.equal(facets.length, 1);
  assert.equal(facets[0].taxonomyName, 'Idioma');
  assert.equal(facets[0].taxonomyNameEn, 'Language');
  assert.equal(facets[0].termName, 'Spanish');
});

test('a hit with no facets has no facets key', () => {
  const out = hitToResult({ _id: 'a', _source: { name: 'A' } });
  assert.equal('facets' in out, false);
});

test('weakMatchText: the tenant text wins', () => {
  assert.equal(weakMatchText('  Call us!  ', '555'), 'Call us!');
});

test('weakMatchText: empty or blank text falls back', () => {
  const fallback = 'No results found for your search. Need help? Call 555.';
  assert.equal(weakMatchText('', '555'), fallback);
  assert.equal(weakMatchText('   ', '555'), fallback);
  assert.equal(weakMatchText(undefined, '555'), fallback);
});

test('weakMatchText: the fallback uses 211 without a number', () => {
  assert.equal(
    weakMatchText(undefined, undefined),
    'No results found for your search. Need help? Call 211.',
  );
});

test('v2CallFailed: the table', () => {
  const ok = response(['a']);
  const base = {
    v2On: true,
    query: 'rent',
    data: undefined as V2Response | undefined,
    isError: false,
    failureCount: 0,
  };
  const failed = (over: Partial<typeof base>) =>
    v2CallFailed({ ...base, ...over });
  assert.equal(failed({}), false);
  assert.equal(failed({ isError: true }), true);
  assert.equal(failed({ failureCount: 1 }), true);
  assert.equal(failed({ data: {} as V2Response }), true);
  assert.equal(failed({ data: { search: {} } as V2Response }), true);
  assert.equal(failed({ data: ok, isError: true, failureCount: 3 }), false);
  assert.equal(failed({ data: ok }), false);
  assert.equal(failed({ data: response([]) }), false);
  assert.equal(failed({ v2On: false, isError: true }), false);
  assert.equal(failed({ query: '', isError: true, failureCount: 2 }), false);
});

test('needLabelsOf: a need code reads the label the response offers; unknown codes have none', () => {
  const data = {
    ...response(['a']),
    clarification: {
      rules_version: 'r',
      questions: [
        {
          id: 'q',
          type: 'need',
          placement: 'before_results',
          stem: 's',
          options: [
            { label: 'Food', parameter: 'needs', value: 'N-FOD-01' },
            { label: 'Housing', parameter: 'passed_needs', value: 'N-HOU-01' },
            { label: 'Skip', parameter: 'urgency', value: 'U-1' },
          ],
          multi_select: false,
          allow_other: false,
          none_of_these: false,
        },
      ],
    },
  } as V2Response;
  const labels = needLabelsOf(data);
  assert.equal(labels.get('N-FOD-01'), 'Food');
  assert.equal(labels.get('N-HOU-01'), 'Housing');
  assert.equal(labels.get('U-1'), undefined);
  assert.equal(needLabelsOf(undefined).size, 0);
});

test('v2ResultsPending: no answer yet for a v2 query is pending, not zero results', () => {
  const base = {
    v2On: true,
    query: 'food',
    data: undefined,
    failed: false,
    placeBlocked: false,
  };
  assert.equal(v2ResultsPending(base), true);
  assert.equal(v2ResultsPending({ ...base, failed: true }), false);
  assert.equal(v2ResultsPending({ ...base, placeBlocked: true }), false);
  assert.equal(v2ResultsPending({ ...base, query: '' }), false);
  assert.equal(v2ResultsPending({ ...base, v2On: false }), false);
  const empty = {
    search: { hits: { total: { value: 0 }, hits: [] } },
  } as unknown as V2Response;
  assert.equal(v2ResultsPending({ ...base, data: empty }), false);
});

test('v2Results: English facet name survives when the locale is en', () => {
  const data = {
    search: {
      hits: {
        total: { value: 1 },
        hits: [{ _id: 'a', _source: { name: 'A', facets: { k: ['v'] } } }],
      },
    },
    facets: [{ key: 'k', name: { en: 'Kind' } }],
  } as unknown as V2Response;
  const out = v2Results(data, [], 'en');
  assert.ok(out);
  assert.match(JSON.stringify(out.results[0].facets), /"Kind"/);
});

test('weakNoteWithHits: weak match with hits shows its own note', () => {
  assert.equal(
    weakNoteWithHits({ weak: true, resultCount: 3 }),
    'Few good results.',
  );
});

test('weakNoteWithHits: no hits leaves the note to the no-results card', () => {
  assert.equal(weakNoteWithHits({ weak: true, resultCount: 0 }), undefined);
});

test('weakNoteWithHits: hits without weak_match show no note', () => {
  assert.equal(weakNoteWithHits({ weak: false, resultCount: 5 }), undefined);
});

test('nearbyNote: none with hits on page 1 shows the note', () => {
  assert.equal(
    nearbyNote({ nearby: 'none', resultCount: 3, page: 1 }),
    "We didn't find good matches nearby. These are the best matches for you.",
  );
});

test('nearbyNote: some, absent or unknown values show no note', () => {
  for (const nearby of ['some', undefined, 'None', '', 'other']) {
    assert.equal(
      nearbyNote({ nearby: nearby as 'some', resultCount: 3, page: 1 }),
      undefined,
    );
  }
});

test('nearbyNote: no hits shows no note', () => {
  assert.equal(
    nearbyNote({ nearby: 'none', resultCount: 0, page: 1 }),
    undefined,
  );
});

test('nearbyNote: page 2 shows no note', () => {
  assert.equal(
    nearbyNote({ nearby: 'none', resultCount: 3, page: 2 }),
    undefined,
  );
});

const noteData = (extra: Record<string, unknown> = {}) =>
  ({
    nearby: 'none',
    resolved_location: { regions: [{ name: 'Tacoma' }], unlocated: 'none' },
    ...extra,
  }) as never;
const noteState = {
  weak: true,
  resultCount: 3,
  matchCount: 3,
  page: 1,
  contactNumber: '555',
  loading: false,
};

test('resultsNoteOf: one note, weak before nearby before area', () => {
  assert.equal(resultsNoteOf(noteData(), noteState)?.kind, 'weak');
  assert.equal(
    resultsNoteOf(noteData(), { ...noteState, weak: false })?.kind,
    'nearby',
  );
  assert.equal(
    resultsNoteOf(noteData({ nearby: 'some' }), { ...noteState, weak: false })
      ?.kind,
    'area',
  );
  assert.equal(resultsNoteOf(null, { ...noteState, weak: false }), undefined);
});

test('resultsNoteOf: the weak note carries the number to call', () => {
  assert.deepEqual(resultsNoteOf(noteData(), noteState), {
    kind: 'weak',
    text: 'Few good results.',
    number: '555',
  });
  assert.deepEqual(
    resultsNoteOf(noteData(), { ...noteState, contactNumber: undefined }),
    { kind: 'weak', text: 'Few good results.', number: '211' },
  );
});

test('resultsNoteOf: page 2 and loading keep only the area note', () => {
  assert.equal(
    resultsNoteOf(noteData(), { ...noteState, page: 2 })?.kind,
    'area',
  );
  assert.equal(
    resultsNoteOf(noteData(), { ...noteState, loading: true })?.kind,
    'area',
  );
});

test('resultsNoteOf: an applied typed town leaves the slot to the other notes', () => {
  const data = noteData({
    location_used: { source: 'query', region: { id: 'p', name: 'Tacoma' } },
  });
  assert.equal(resultsNoteOf(data, noteState)?.kind, 'weak');
  for (const state of [
    { ...noteState, page: 2 },
    { ...noteState, loading: true },
  ]) {
    assert.equal(resultsNoteOf(data, state), undefined);
  }
});

test('resultsNoteOf: a typed-town offer wins, also while loading', () => {
  const region = { id: 'p', name: 'Spokane' };
  const data = noteData({
    location_note: {
      type: 'offer',
      reason: 'weak_match',
      options: [{ region, matched_text: 'spokane' }],
    },
  });
  assert.equal(
    resultsNoteOf(data, { ...noteState, loading: true })?.kind,
    'town',
  );
});

test('resultsNoteOf: crisis pins alone hide the weak note but keep the nearby note', () => {
  const pinsOnly = { ...noteState, resultCount: 1, matchCount: 0 };
  assert.equal(resultsNoteOf(noteData(), pinsOnly)?.kind, 'nearby');
  assert.equal(
    resultsNoteOf(noteData({ nearby: 'some' }), pinsOnly)?.kind,
    'area',
  );
});

test('wiring: the note gets all results and the non-crisis count', () => {
  const render = readFileSync(
    'src/app/(app)/features/search/components/render-results-v2.tsx',
    'utf8',
  );
  assert.match(
    render,
    /resultCount: results\.length,\s*matchCount: nonCrisisCount\(/,
  );
});

test('nonCrisisCount: crisis pins alone do not count as results for the weak note', () => {
  const hits = [{ _id: 'p1', crisis_pin: true as const }, { _id: 'r1' }];
  assert.equal(nonCrisisCount([{ _id: 'p1' }], hits), 0);
  assert.equal(nonCrisisCount([{ _id: 'p1' }, { _id: 'r1' }], hits), 1);
});
