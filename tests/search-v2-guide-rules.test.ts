import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  liftQueryString,
  serializeSearchUrl,
} from '../src/app/(app)/features/search/intent';
import {
  asksLocationStep,
  canSubmitSearch,
  hasSavedLocation,
  keepsGuideOpen,
  KEEPS_GUIDE_OPEN_SELECTOR,
  placeWriteStillValid,
  runsEmptySearch,
  activeSuggestionIndex,
} from '../src/app/(app)/features/search/v2/guide-rules';
import { guideQuestionOf } from '../src/app/(app)/features/search/v2/v2-contract';
import {
  isDirectResultsLink,
  resultsUrlFor,
  toLandingUrl,
} from '../src/app/(app)/features/search/v2/landing';
import { v2SearchQueryOptions } from '../src/app/(app)/features/search/v2/use-v2-search';

const V1_QUERY =
  'query=food&location=Syracuse&coords=-76.1,43.0&query_type=text';

function lifted(query: string) {
  const { intent, envelope } = liftQueryString(query);
  return { intent, url: serializeSearchUrl(intent, envelope, '') };
}

test('v2 query options do not refetch on window focus', () => {
  const options = v2SearchQueryOptions({
    tenantId: 't',
    locale: 'en',
    callString: 'q=food',
    limit: undefined,
    enabled: true,
  });
  assert.equal(options.refetchOnWindowFocus, false);
});

test('a pending place write runs only while the URL params are unchanged', () => {
  assert.equal(
    placeWriteStillValid({
      scheduledParams: 'query=a',
      currentParams: 'query=a',
    }),
    true,
  );
  assert.equal(
    placeWriteStillValid({
      scheduledParams: 'query=a',
      currentParams: 'query=b',
    }),
    false,
  );
});

test('a second submit is blocked once one is sent or while busy', () => {
  assert.equal(
    canSubmitSearch({ alreadySubmitted: false, isBusy: false }),
    true,
  );
  assert.equal(
    canSubmitSearch({ alreadySubmitted: true, isBusy: false }),
    false,
  );
  assert.equal(
    canSubmitSearch({ alreadySubmitted: false, isBusy: true }),
    false,
  );
});

test('needs and passed_needs decode and encode', () => {
  const valid = lifted('needs=N-ABC-01,N-DEF&passed_needs=N-X,N-GHI-02');
  assert.deepEqual(valid.intent.needs, {
    stated: true,
    value: ['N-ABC-01', 'N-DEF'],
  });
  assert.deepEqual(valid.intent.passedNeeds, {
    stated: true,
    value: ['N-X', 'N-GHI-02'],
  });
  assert.equal(
    valid.url,
    '/search?needs=N-ABC-01%2CN-DEF&passed_needs=N-X%2CN-GHI-02',
  );
  const again = lifted(valid.url.split('?')[1]);
  assert.deepEqual(again.intent.needs, valid.intent.needs);
  assert.deepEqual(again.intent.passedNeeds, valid.intent.passedNeeds);
});

test('empty and junk needs are not stated', () => {
  for (const query of [
    'needs=',
    'needs=junk',
    'passed_needs=',
    'passed_needs=zz',
  ]) {
    const result = lifted(query);
    assert.equal(result.intent.needs.stated, false, query);
    assert.equal(result.intent.passedNeeds.stated, false, query);
    assert.equal(result.url, '/search', query);
  }
});

test('mixed needs keep only the valid codes', () => {
  const mixed = lifted('needs=N-ABC,junk,N-ABC&passed_needs=N-X,zz');
  assert.deepEqual(mixed.intent.needs, { stated: true, value: ['N-ABC'] });
  assert.deepEqual(mixed.intent.passedNeeds, { stated: true, value: ['N-X'] });
  assert.equal(mixed.url, '/search?needs=N-ABC&passed_needs=N-X');
});

test('a v1 URL without v2 keys lifts to no v2 slots and is stable after one pass', () => {
  const first = lifted(V1_QUERY);
  assert.equal(
    first.url,
    '/search?query=food&query_type=text&location=Syracuse&coords=-76.1%2C43',
  );
  for (const slot of [
    'needs',
    'passedNeeds',
    'asked',
    'urgency',
    'refine',
  ] as const) {
    assert.equal(first.intent[slot].stated, false, slot);
  }
  const second = lifted(first.url.split('?')[1]);
  assert.equal(second.url, first.url);
});

test('hasSavedLocation trusts URL location, everywhere and picked places', () => {
  const none = {
    urlLocation: null,
    urlCoords: null,
    searchLocation: null,
    searchCoordinates: null,
    searchRegion: null,
  };
  assert.equal(hasSavedLocation(none), false);
  assert.equal(hasSavedLocation({ ...none, urlLocation: 'Syracuse' }), true);
  assert.equal(
    hasSavedLocation({
      ...none,
      searchLocation: 'Syracuse',
      searchCoordinates: [],
    }),
    false,
  );
  assert.equal(
    hasSavedLocation({
      ...none,
      searchLocation: 'Syracuse',
      searchCoordinates: [-76.1, 43],
    }),
    true,
  );
});

test('asksLocationStep follows the location rules', () => {
  const base = {
    locationDone: false,
    isEmergency: false,
    used: 0,
    onPage: true,
    hasGuideQuestion: false,
    requireLocation: false,
  };
  assert.equal(asksLocationStep({ ...base, locationDone: true }), false);
  assert.equal(asksLocationStep({ ...base, isEmergency: true }), false);
  assert.equal(asksLocationStep({ ...base, requireLocation: true }), true);
  assert.equal(asksLocationStep({ ...base, onPage: false }), true);
  assert.equal(asksLocationStep(base), false);
});

test('keepsGuideOpen is true only inside header, dialog or sheet overlay', () => {
  const inside = { closest: () => ({}) };
  const outside = { closest: () => null };
  assert.equal(keepsGuideOpen(inside as unknown as EventTarget), true);
  assert.equal(keepsGuideOpen(outside as unknown as EventTarget), false);
  assert.equal(keepsGuideOpen(null), false);
});

test('resultsUrlFor writes a results URL with sllc and no refine', () => {
  assert.equal(
    resultsUrlFor(V1_QUERY, 'classic', '/search'),
    '/search/search?query=food&query_type=text&location=Syracuse&coords=-76.1%2C43&sllc=1',
  );
});

test('toLandingUrl moves a results URL to /find', () => {
  assert.equal(toLandingUrl('/search'), '/find');
  assert.equal(toLandingUrl('/search?query=food'), '/find?query=food&refine=1');
  assert.equal(
    toLandingUrl('/search?query=a&refine=0'),
    '/find?query=a&refine=0',
  );
  assert.equal(toLandingUrl('/search?location=x'), '/find?location=x');
});

test('isDirectResultsLink needs a taxonomy, organization, or needs without a query', () => {
  const link = (query: string) =>
    isDirectResultsLink(new URLSearchParams(query));
  assert.equal(link('taxonomy=BD-1800'), true);
  assert.equal(link('organization_id=abc'), true);
  assert.equal(link('needs=N-ABC'), true);
  assert.equal(link('query=food&needs=N-ABC'), false);
  assert.equal(link('query=food'), false);
});

test('the keyboard focus proxy, which Edit creates outside the popup, keeps the guide open', () => {
  assert.match(KEEPS_GUIDE_OPEN_SELECTOR, /\[data-focus-proxy\]/);
});

test('a response with only beside-results questions asks no location step on the page', () => {
  const response = (placement: string) =>
    ({
      clarification: {
        questions: [{ id: 'start', type: 'need', placement }],
      },
    }) as unknown as Parameters<typeof guideQuestionOf>[0];
  const step = (placement: string) =>
    asksLocationStep({
      locationDone: false,
      isEmergency: false,
      used: 0,
      onPage: true,
      hasGuideQuestion: guideQuestionOf(response(placement), 0) !== undefined,
      requireLocation: false,
    });
  assert.equal(step('with_results'), false);
  assert.equal(step('before_results'), true);
});

test('an empty box runs the search only when typed or the page has no query', () => {
  assert.equal(runsEmptySearch({ typed: true, pageHasQuery: true }), true);
  assert.equal(runsEmptySearch({ typed: false, pageHasQuery: false }), true);
  assert.equal(runsEmptySearch({ typed: false, pageHasQuery: true }), false);
});

test('a hidden suggestion list has no active suggestion', () => {
  assert.equal(
    activeSuggestionIndex({ listOpen: false, active: 1, count: 3 }),
    -1,
  );
  assert.equal(
    activeSuggestionIndex({ listOpen: true, active: 1, count: 3 }),
    1,
  );
  assert.equal(
    activeSuggestionIndex({ listOpen: true, active: 3, count: 3 }),
    -1,
  );
});
