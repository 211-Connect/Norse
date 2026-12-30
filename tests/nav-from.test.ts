import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { i18nRouter } from 'next-i18n-router';
import { NextRequest } from 'next/server';

import { refinementTypeOf } from '../src/app/(app)/features/search/utils/refinementType';
import {
  NAV_FROM_COOKIE,
  NAV_FROM_REQUEST_HEADER,
  cardEntryOf,
  decodeForwardedNavFrom,
  encodeNavFrom,
  isSpeculativeRequest,
  navFromCookiePath,
  navFromCookieValues,
  navFromRouteKindOfPath,
  parseNavFrom,
  pickNavFrom,
  resourceNavHeaders,
  resourcePageEntry,
  searchNavHeaders,
} from '../src/app/(app)/shared/lib/nav-from/nav-from';
import { ResourceEntry } from '../src/app/(app)/shared/lib/analytics';
import {
  rawSearchParams,
  rewriteSearchUrl,
  UNSTATED,
  type SearchIntent,
} from '../src/app/(app)/features/search/intent';
import {
  finishNavFrom,
  takeNavFrom,
} from '../src/middlewares/navFromMiddleware';

const SEARCH_ID = '0193b6e2-7c41-7f3a-9d2e-3f17a8821c4b';
const OTHER_ID = '0193b6e2-8821-7aaa-8bbb-1234567890ab';

describe('nav-from value', () => {
  test('encodes a result click as <searchId>.result.<rank>.<entry>', () => {
    for (const entry of ['search_card', 'topic_card'] as const) {
      assert.equal(
        encodeNavFrom({
          routeKind: 'resource',
          searchId: SEARCH_ID,
          rank: 3,
          entry,
        }),
        `${SEARCH_ID}.result.3.${entry}`,
      );
    }
  });

  test('encodes each refinement type as <searchId>.<type>', () => {
    for (const refinementType of [
      'next_page',
      'refine',
      'answered_questions',
      'widened_distance',
      'filter_changed',
      'sort_changed',
      'age_changed',
      'narrowed_distance',
      'area_changed',
    ] as const) {
      assert.equal(
        encodeNavFrom({
          routeKind: 'search',
          searchId: SEARCH_ID,
          refinementType,
        }),
        `${SEARCH_ID}.${refinementType}`,
      );
    }
  });

  test('parse lower-cases the searchId', () => {
    assert.deepEqual(
      parseNavFrom(`${SEARCH_ID.toUpperCase()}.result.1.topic_card`),
      {
        routeKind: 'resource',
        searchId: SEARCH_ID,
        rank: 1,
        entry: 'topic_card',
      },
    );
  });

  test('the page splits what the proxy forwarded back into the same value', () => {
    for (const navFrom of [
      {
        routeKind: 'resource',
        searchId: SEARCH_ID,
        rank: 25,
        entry: 'search_card',
      },
      {
        routeKind: 'resource',
        searchId: SEARCH_ID,
        rank: 2_147_483_647,
        entry: 'topic_card',
      },
      { routeKind: 'search', searchId: SEARCH_ID, refinementType: 'refine' },
    ] as const) {
      assert.deepEqual(decodeForwardedNavFrom(encodeNavFrom(navFrom)), navFrom);
    }
    assert.equal(decodeForwardedNavFrom(null), undefined);
    assert.equal(decodeForwardedNavFrom(''), undefined);
  });

  test('round-trips through parse', () => {
    assert.deepEqual(parseNavFrom(`${SEARCH_ID}.result.25.search_card`), {
      routeKind: 'resource',
      searchId: SEARCH_ID,
      rank: 25,
      entry: 'search_card',
    });
    const longest = `${SEARCH_ID}.result.2147483647.search_card`;
    assert.equal(parseNavFrom(longest)?.routeKind, 'resource');
    assert.deepEqual(parseNavFrom(`${SEARCH_ID}.next_page`), {
      routeKind: 'search',
      searchId: SEARCH_ID,
      refinementType: 'next_page',
    });
  });

  test('a result click without an entry (set before ISS-3069) is a search card', () => {
    assert.deepEqual(parseNavFrom(`${SEARCH_ID}.result.25`), {
      routeKind: 'resource',
      searchId: SEARCH_ID,
      rank: 25,
      entry: 'search_card',
    });
  });

  test('rejects anything unexpected', () => {
    const invalid = [
      undefined,
      '',
      'B.result.3',
      `${SEARCH_ID}`,
      `${SEARCH_ID}.result`,
      `${SEARCH_ID}.result.0`,
      `${SEARCH_ID}.result.-1`,
      `${SEARCH_ID}.result.03`,
      `${SEARCH_ID}.result.2147483648`,
      `${SEARCH_ID}.result.3.4`,
      `${SEARCH_ID}.result.3.deep_link`,
      `${SEARCH_ID}.result.3.unknown`,
      `${SEARCH_ID}.result.3.Topic_Card`,
      `${SEARCH_ID}.result.3.topic_card.x`,
      `${SEARCH_ID}.result.3.`,
      `${SEARCH_ID}.refine.topic_card`,
      `${SEARCH_ID}.result.3e1`,
      `${SEARCH_ID}.result. 3`,
      `${SEARCH_ID}.next_page.2`,
      `${SEARCH_ID}.Next_Page`,
      `${SEARCH_ID}.new_search`,
      `${SEARCH_ID}.refine\r\nx-evil: 1`,
      `${SEARCH_ID.slice(0, 35)}g.refine`,
      `{${SEARCH_ID}}.refine`,
      `${SEARCH_ID}.refine${'x'.repeat(80)}`,
    ];
    for (const value of invalid) {
      assert.equal(parseNavFrom(value), undefined, String(value));
    }
  });
});

describe('nav-from routing', () => {
  test('knows the search page and resource pages, with locale and trailing slash', () => {
    assert.equal(navFromRouteKindOfPath('/search'), 'search');
    assert.equal(navFromRouteKindOfPath('/es/search/'), 'search');
    assert.equal(navFromRouteKindOfPath('/search/abc'), 'resource');
    assert.equal(navFromRouteKindOfPath('/es/search/abc/'), 'resource');
  });

  test('ignores every other page', () => {
    for (const path of [
      '/',
      '/favorites',
      '/search/abc/details/original',
      '/xx/search',
      '/es/es/search',
      '/food/near/richmond',
    ]) {
      assert.equal(navFromRouteKindOfPath(path), undefined, path);
    }
  });

  test('cookie path is the target path without a trailing slash', () => {
    assert.equal(navFromCookiePath('/es/search/abc/'), '/es/search/abc');
    assert.equal(navFromCookiePath('/search'), '/search');
    assert.equal(navFromCookiePath('/'), '/');
  });

  test('reads every nav-from value of a Cookie header in order', () => {
    assert.deepEqual(
      navFromCookieValues(
        `session-id=abc; ${NAV_FROM_COOKIE}=a; other=1; ${NAV_FROM_COOKIE}=b`,
      ),
      ['a', 'b'],
    );
    assert.deepEqual(navFromCookieValues(null), []);
  });

  test('picks the first valid value of the page kind', () => {
    const values = [
      'garbage',
      `${OTHER_ID}.refine`,
      `${SEARCH_ID}.result.3.topic_card`,
    ];
    assert.deepEqual(pickNavFrom(values, 'resource'), {
      routeKind: 'resource',
      searchId: SEARCH_ID,
      rank: 3,
      entry: 'topic_card',
    });
    assert.deepEqual(pickNavFrom(values, 'search'), {
      routeKind: 'search',
      searchId: OTHER_ID,
      refinementType: 'refine',
    });
  });
});

describe('Norse-API headers', () => {
  test('a resource call gets x-search-id and x-rank', () => {
    assert.deepEqual(resourceNavHeaders(SEARCH_ID, 3), {
      'x-search-id': SEARCH_ID,
      'x-rank': '3',
    });
  });

  test('a resource call gets x-entry when one is given', () => {
    assert.deepEqual(resourceNavHeaders(SEARCH_ID, 3, 'topic_card'), {
      'x-search-id': SEARCH_ID,
      'x-rank': '3',
      'x-entry': 'topic_card',
    });
    assert.deepEqual(resourceNavHeaders(undefined, undefined, 'deep_link'), {
      'x-entry': 'deep_link',
    });
    for (const entry of ['unknown', 'Deep_Link', 'x\r\ny', '']) {
      assert.deepEqual(resourceNavHeaders(undefined, undefined, entry), {});
    }
  });

  test('a card of a topic-card search is topic_card, any other search_card', () => {
    assert.equal(cardEntryOf(ResourceEntry.TopicCard), 'topic_card');
    for (const entry of [
      ResourceEntry.SearchCard,
      ResourceEntry.DeepLink,
      ResourceEntry.Unknown,
    ]) {
      assert.equal(cardEntryOf(entry), 'search_card', entry);
    }
  });

  test('a page view without a result click is a deep link', () => {
    assert.equal(resourcePageEntry(undefined), 'deep_link');
    assert.equal(resourcePageEntry({ entry: 'topic_card' }), 'topic_card');
    assert.equal(resourcePageEntry({ entry: 'search_card' }), 'search_card');
  });

  test('a search call gets x-parent-request-id and x-refinement-type', () => {
    assert.deepEqual(searchNavHeaders(SEARCH_ID, 'widened_distance'), {
      'x-parent-request-id': SEARCH_ID,
      'x-refinement-type': 'widened_distance',
    });
  });

  test('nothing without a valid pair', () => {
    assert.deepEqual(resourceNavHeaders(undefined, undefined), {});
    assert.deepEqual(resourceNavHeaders(SEARCH_ID, undefined), {});
    assert.deepEqual(resourceNavHeaders('B', 3), {});
    assert.deepEqual(resourceNavHeaders(SEARCH_ID, 0), {});
    assert.deepEqual(resourceNavHeaders(SEARCH_ID, 2_147_483_648), {});
    assert.deepEqual(searchNavHeaders(SEARCH_ID, undefined), {});
    assert.deepEqual(searchNavHeaders(SEARCH_ID, 'result'), {});
    assert.deepEqual(searchNavHeaders('x\r\ny', 'refine'), {});
  });
});

describe('speculative requests', () => {
  test('browser and router prefetch markers', () => {
    for (const [name, value] of [
      ['sec-purpose', 'prefetch'],
      ['sec-purpose', 'prefetch;prerender'],
      ['purpose', 'prefetch'],
      ['x-purpose', 'preview'],
      ['x-moz', 'prefetch'],
      ['next-router-prefetch', '1'],
      ['next-router-segment-prefetch', '/_tree'],
    ]) {
      assert.equal(isSpeculativeRequest(new Headers({ [name]: value })), true);
    }
  });

  test('a plain navigation is not speculative', () => {
    assert.equal(
      isSpeculativeRequest(new Headers({ 'sec-fetch-mode': 'navigate' })),
      false,
    );
  });
});

const i18nConfig = { defaultLocale: 'en', locales: ['en', 'es'] };

function request(
  path: string,
  {
    cookie,
    method = 'GET',
    headers = {},
  }: {
    cookie?: string;
    method?: string;
    headers?: Record<string, string>;
  } = {},
) {
  return new NextRequest(new URL(path, 'https://tenant.example'), {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...headers },
  });
}

/** What the proxy does: take before i18nRouter, a cache policy, then finish. */
function proxy(req: NextRequest) {
  const consumed = takeNavFrom(req);
  const response = i18nRouter(req, i18nConfig);
  response.headers.set('Cache-Control', 'private, max-age=1800');
  finishNavFrom(response, consumed);
  return {
    consumed,
    response,
    pageHeader: response.headers.get(
      `x-middleware-request-${NAV_FROM_REQUEST_HEADER}`,
    ),
    navFromSetCookies: response.headers
      .getSetCookie()
      .filter((cookie) => cookie.startsWith(`${NAV_FROM_COOKIE}=`)),
  };
}

describe('proxy consumes the cookie of its navigation', () => {
  test('a resource page passes the result on and deletes the cookie in the same response', () => {
    const { pageHeader, navFromSetCookies, response } = proxy(
      request('/search/abc', {
        cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.3.topic_card; session-id=x`,
      }),
    );
    assert.equal(pageHeader, `${SEARCH_ID}.result.3.topic_card`);
    assert.equal(navFromSetCookies.length, 1);
    assert.match(navFromSetCookies[0], /^nav-from=;/);
    assert.match(navFromSetCookies[0], /Path=\/search\/abc(;|$)/);
    assert.match(navFromSetCookies[0], /Max-Age=0/);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
  });

  test('the search page passes a refinement on, for the locale-prefixed path', () => {
    const { pageHeader, navFromSetCookies } = proxy(
      request('/es/search?page=2', {
        cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.next_page`,
      }),
    );
    assert.equal(pageHeader, `${SEARCH_ID}.next_page`);
    assert.match(navFromSetCookies[0], /Path=\/es\/search(;|$)/);
  });

  test('a trailing slash deletes the cookie set for the path without it', () => {
    const { navFromSetCookies } = proxy(
      request('/search/abc/', {
        cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.1`,
      }),
    );
    assert.match(navFromSetCookies[0], /Path=\/search\/abc(;|$)/);
  });

  test('a resource page skips a refinement cookie scoped to /search and takes its own', () => {
    const { pageHeader, navFromSetCookies } = proxy(
      request('/search/abc', {
        cookie: `${NAV_FROM_COOKIE}=${OTHER_ID}.refine; ${NAV_FROM_COOKIE}=${SEARCH_ID}.result.2`,
      }),
    );
    assert.equal(pageHeader, `${SEARCH_ID}.result.2.search_card`);
    assert.equal(navFromSetCookies.length, 1);
  });

  test('a result cookie is not consumed by the search page', () => {
    const { consumed, pageHeader, navFromSetCookies, response } = proxy(
      request('/search', {
        cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.3`,
      }),
    );
    assert.equal(consumed, undefined);
    assert.equal(pageHeader, null);
    assert.deepEqual(navFromSetCookies, []);
    assert.equal(
      response.headers.get('cache-control'),
      'private, max-age=1800',
    );
  });

  test('another page leaves the cookie alone', () => {
    const { consumed, navFromSetCookies } = proxy(
      request('/favorites', {
        cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.3`,
      }),
    );
    assert.equal(consumed, undefined);
    assert.deepEqual(navFromSetCookies, []);
  });

  test('an invalid cookie is ignored and not forwarded', () => {
    const { consumed, pageHeader } = proxy(
      request('/search/abc', {
        cookie: `${NAV_FROM_COOKIE}=B.result.3`,
      }),
    );
    assert.equal(consumed, undefined);
    assert.equal(pageHeader, null);
  });

  test('a client cannot forge the page header', () => {
    const { pageHeader } = proxy(
      request('/search/abc', {
        headers: { [NAV_FROM_REQUEST_HEADER]: `${SEARCH_ID}.result.3` },
      }),
    );
    assert.equal(pageHeader, null);
  });

  test('a prefetch does not consume the cookie', () => {
    for (const headers of <Record<string, string>[]>[
      { 'sec-purpose': 'prefetch' },
      { purpose: 'prefetch' },
      { 'next-router-prefetch': '1' },
    ]) {
      const { consumed, pageHeader, navFromSetCookies } = proxy(
        request('/search/abc', {
          cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.3`,
          headers,
        }),
      );
      assert.equal(consumed, undefined, JSON.stringify(headers));
      assert.equal(pageHeader, null);
      assert.deepEqual(navFromSetCookies, []);
    }
  });

  test('a server action does not consume the cookie', () => {
    const { consumed } = proxy(
      request('/search/abc', {
        method: 'POST',
        cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.3`,
        headers: { 'next-action': 'abc' },
      }),
    );
    assert.equal(consumed, undefined);
  });

  test('a locale redirect leaves the cookie for the page it leads to', () => {
    const req = request('/search/abc', {
      cookie: `${NAV_FROM_COOKIE}=${SEARCH_ID}.result.3; NEXT_LOCALE=es`,
    });
    const consumed = takeNavFrom(req);
    const response = i18nRouter(req, {
      ...i18nConfig,
      localeCookie: 'NEXT_LOCALE',
    });
    finishNavFrom(response, consumed);
    assert.ok(response.headers.get('location'));
    assert.deepEqual(
      response.headers
        .getSetCookie()
        .filter((cookie) => cookie.startsWith(`${NAV_FROM_COOKIE}=`)),
      [],
    );
  });
});

describe('refinement type of a results-page change', () => {
  const unchanged = { filters: UNSTATED, age: UNSTATED };
  const at = (value: string) => ({
    ...unchanged,
    distance: { stated: true, value } as const,
    region: UNSTATED,
    location: { stated: true, value: '1200 3rd Ave, Seattle' } as const,
  });
  /** An area search (docs/area-search.md); no miles is "Area only". */
  const area = (region: string, miles?: string) => ({
    ...unchanged,
    distance:
      miles === undefined
        ? UNSTATED
        : ({ stated: true, value: miles } as const),
    region: { stated: true, value: region } as const,
    location: { stated: true, value: 'Seattle, Washington' } as const,
  });
  const SEATTLE = 'place:5363000';
  const KING_COUNTY = 'county:53033';

  test('a larger radius, or "any", widens the distance', () => {
    assert.equal(refinementTypeOf(at('10'), at('25')), 'widened_distance');
    assert.equal(refinementTypeOf(at('10'), at('0')), 'widened_distance');
  });

  test('a smaller radius narrows the distance; not stated is "any", as in the request', () => {
    assert.equal(refinementTypeOf(at('25'), at('10')), 'narrowed_distance');
    assert.equal(refinementTypeOf(at('0'), at('25')), 'narrowed_distance');
    const unstated = { ...at('0'), distance: UNSTATED };
    assert.equal(refinementTypeOf(unstated, at('25')), 'narrowed_distance');
    assert.equal(refinementTypeOf(unstated, at('0')), 'refine');
  });

  test('a filter added, removed or cleared is filter_changed', () => {
    const none = at('10');
    const with_ = (filters: Record<string, string[]>) => ({
      ...none,
      filters: { stated: true, value: filters } as const,
    });
    const food = with_({ service_type: ['Food'] });
    assert.equal(refinementTypeOf(none, food), 'filter_changed');
    assert.equal(
      refinementTypeOf(food, with_({ service_type: [] })),
      'filter_changed',
    );
    assert.equal(refinementTypeOf(food, none), 'filter_changed');
    assert.equal(
      refinementTypeOf(none, with_({ service_type: [] })),
      'refine',
      'an empty filter is no filter',
    );
    assert.equal(
      refinementTypeOf(
        with_({ a: ['1', '2'], b: ['3'] }),
        with_({ b: ['3'], a: ['2', '1'] }),
      ),
      'refine',
      'the order is not a change',
    );
  });

  test('an age set, changed or removed is age_changed', () => {
    const aged = (age: number) => ({
      ...at('10'),
      age: { stated: true, value: age } as const,
    });
    assert.equal(refinementTypeOf(at('10'), aged(65)), 'age_changed');
    assert.equal(refinementTypeOf(aged(65), aged(30)), 'age_changed');
    assert.equal(refinementTypeOf(aged(65), at('10')), 'age_changed');
    assert.equal(refinementTypeOf(at('10'), aged(0)), 'refine', '0 is no age');
  });

  test('no change, or several at once, is refine', () => {
    assert.equal(refinementTypeOf(at('10'), at('10')), 'refine');
    assert.equal(
      refinementTypeOf(at('10'), {
        ...at('25'),
        age: { stated: true, value: 65 },
      }),
      'refine',
    );
  });

  test('another place of a point search is area_changed, whatever its distance', () => {
    const moved = {
      ...at('25'),
      location: { stated: true, value: 'Yakima' } as const,
    };
    assert.equal(refinementTypeOf(at('10'), moved), 'area_changed');
  });

  test('the changes the filter panel makes to a results page URL', () => {
    const typeOf = (
      search: string,
      change: (intent: SearchIntent) => SearchIntent,
    ) => {
      let type: string | undefined;
      rewriteSearchUrl(
        rawSearchParams(search),
        (intent) => {
          const next = change(intent);
          type = refinementTypeOf(intent, next);
          return next;
        },
        { newSearch: true },
      );
      return type;
    };
    const url =
      'query=food&query_type=text&location=Seattle&coords=-122.33,47.6&distance=10&age=65&sort=name&filters[service_type][0]=Food';
    const stated = <T>(value: T) => ({ stated: true, value }) as const;

    assert.equal(
      typeOf(url, (i) => ({ ...i })),
      'refine',
      'nothing changed',
    );
    assert.equal(
      typeOf(url, (i) => ({
        ...i,
        filters: stated({ service_type: ['Food', 'Housing'] }),
      })),
      'filter_changed',
    );
    assert.equal(
      typeOf(url, (i) => ({ ...i, filters: UNSTATED })),
      'filter_changed',
    );
    assert.equal(
      typeOf(url, (i) => ({ ...i, age: stated(30) })),
      'age_changed',
    );
    assert.equal(
      typeOf(url, (i) => ({ ...i, distance: stated('5') })),
      'narrowed_distance',
    );
    assert.equal(
      typeOf(url, (i) => ({ ...i, distance: stated('0') })),
      'widened_distance',
    );
  });

  test('a radius past an area that had "Area only" or a smaller one widens the distance', () => {
    assert.equal(
      refinementTypeOf(area(SEATTLE), area(SEATTLE, '50')),
      'widened_distance',
    );
    assert.equal(
      refinementTypeOf(area(SEATTLE, '0'), area(SEATTLE, '10')),
      'widened_distance',
    );
    assert.equal(
      refinementTypeOf(area(SEATTLE, '10'), area(SEATTLE, '25')),
      'widened_distance',
    );
  });

  test('"Area only" or a smaller radius past the same area narrows the distance', () => {
    assert.equal(
      refinementTypeOf(area(SEATTLE, '50'), area(SEATTLE)),
      'narrowed_distance',
    );
    assert.equal(
      refinementTypeOf(area(SEATTLE, '50'), area(SEATTLE, '0')),
      'narrowed_distance',
    );
    assert.equal(
      refinementTypeOf(area(SEATTLE, '25'), area(SEATTLE, '10')),
      'narrowed_distance',
    );
    assert.equal(refinementTypeOf(area(SEATTLE), area(SEATTLE)), 'refine');
  });

  test('an area reads its miles as the request does: capped at 100, "Area only" when not a number', () => {
    assert.equal(
      refinementTypeOf(area(SEATTLE, '100'), area(SEATTLE, '500')),
      'refine',
    );
    assert.equal(
      refinementTypeOf(area(SEATTLE, 'abc'), area(SEATTLE, '5')),
      'widened_distance',
    );
  });

  test('another area, or a change between an area and a point, is area_changed', () => {
    assert.equal(
      refinementTypeOf(area(SEATTLE), area(KING_COUNTY, '50')),
      'area_changed',
    );
    assert.equal(
      refinementTypeOf(at('10'), area(SEATTLE, '50')),
      'area_changed',
    );
    assert.equal(refinementTypeOf(area(SEATTLE), at('0')), 'area_changed');
  });

  test('"Area only" written as 0 or left out is the same reach', () => {
    assert.equal(refinementTypeOf(area(SEATTLE, '0'), area(SEATTLE)), 'refine');
  });

  test('an area rounds its miles down, as the request does', () => {
    assert.equal(
      refinementTypeOf(area(SEATTLE, '0.5'), area(SEATTLE, '1')),
      'widened_distance',
    );
    assert.equal(
      refinementTypeOf(area(SEATTLE, '1'), area(SEATTLE, '1.9')),
      'refine',
    );
  });

  test('a region with spaces around it is the same area', () => {
    assert.equal(
      refinementTypeOf(area(` ${SEATTLE} `), area(SEATTLE, '50')),
      'widened_distance',
    );
  });

  test('a region without a location, or with "Everywhere", is a point search', () => {
    const unlocated = (miles: string) => ({
      ...area(SEATTLE, miles),
      location: UNSTATED,
    });
    assert.equal(
      refinementTypeOf(unlocated('10'), unlocated('0')),
      'widened_distance',
    );
    const everywhere = (miles: string) => ({
      ...area(SEATTLE, miles),
      location: { stated: true, value: 'Everywhere' } as const,
    });
    assert.equal(
      refinementTypeOf(everywhere('10'), everywhere('0')),
      'widened_distance',
    );
  });

  test('a region that is not a valid id is a point search', () => {
    assert.equal(
      refinementTypeOf(area('nowhere', '10'), area('nowhere', '0')),
      'widened_distance',
    );
  });
});
