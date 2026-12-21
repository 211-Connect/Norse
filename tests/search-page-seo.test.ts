/**
 * Titles and canonicals of `/search` pages (docs/seo.md, "Search pages"):
 * nothing a link's author writes reaches them (ISS-2670), and a search that
 * is a landing page's points to it (ISS-2671).
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import {
  type LandingSearchRow,
  buildLandingSearchMap,
  codeSetKey,
} from '../src/app/(app)/features/landing-pages/lib/searchMap';
import {
  liftQueryString,
  serializeSearchUrl,
} from '../src/app/(app)/features/search/intent';
import {
  configuredTopicName,
  joinTaxonomyNames,
  landingCanonicalPath,
  searchSeoTexts,
} from '../src/app/(app)/features/search/seo/searchSeo';
import { namesFromTerms } from '../src/app/(app)/features/search/seo/seo-names';
import {
  taxonomyCanonicalSearch,
  taxonomySearchCodes,
} from '../src/app/(app)/features/search/utils/taxonomyCanonical';
import { createBudget } from '../src/utilities/withinBudget';

const seattle = {
  id: 'place:5363000',
  type: 'place' as const,
  name: 'Seattle',
  state: 'WA',
};
const lewis = {
  id: 'county:53041',
  type: 'county' as const,
  name: 'Lewis County, WA',
  state: 'WA',
};
const row = (
  topicId: string,
  region: typeof seattle | typeof lewis,
  path: string | null,
  listed = true,
): LandingSearchRow => ({
  topicId,
  region,
  placeSlug: region === seattle ? 'seattle-wa' : 'lewis-county-wa',
  listed,
  path,
});
const topic = (id: string, name: string, query: string) => ({
  id,
  name,
  search: { queryType: 'taxonomy', query },
});

const topics = [
  topic('1', 'Free Meals', 'BD-5000.8300'),
  topic('2', 'Rent Assistance', 'BH-3800.7000, BH-3800.7250'),
  topic('3', 'Soup', 'BD-5000.8300'),
  topic('4', 'Hidden', 'PH-1000'),
];
const rows = [
  row('1', seattle, 'free-meals/seattle-wa'),
  // Coverage hides it: noindex, or redirected to a bigger area.
  row('1', lewis, 'free-meals/lewis-county-wa', false),
  row('2', lewis, 'rent-assistance/lewis-county-wa'),
  row('4', seattle, 'hidden/seattle-wa', false),
];
const map = buildLandingSearchMap(topics, rows);

const canonical = (search: string, { on = map, locale = 'en' } = {}) => {
  const { intent } = liftQueryString(search);
  const codes = taxonomySearchCodes(intent, { v2: false });
  return (
    codes &&
    landingCanonicalPath({
      map: on,
      codes,
      intent,
      rawParams: Object.fromEntries(new URLSearchParams(search)),
      locale,
      defaultLocale: 'en',
    })
  );
};

const inSeattle =
  'query=BD-5000.8300&query_label=Free+Meals&query_type=taxonomy&location=Seattle%2C+WA&region=place%3A5363000&coords=-122.330286%2C47.603243';
const watt =
  'query=BH-3800.7250%2CBH-3800.7000&query_label=Rent+Assistance&query_type=taxonomy&location=Lewis+County%2C+WA&region=county%3A53041&entry=topic_card&gclid=abc123';

describe('landing-page canonical', () => {
  test('a topic and place search points to its landing page', () => {
    assert.equal(canonical(inSeattle), '/free-meals/seattle-wa');
  });

  test('a Watt ad URL does too, whatever the code order and tracking', () => {
    assert.equal(canonical(watt), '/rent-assistance/lewis-county-wa');
  });

  test('another locale gets its prefix', () => {
    assert.equal(
      canonical(inSeattle, { locale: 'es' }),
      '/es/free-meals/seattle-wa',
    );
  });

  test('label and location text change nothing', () => {
    assert.equal(
      canonical(
        inSeattle
          .replace('Free+Meals', 'buy+now')
          .replace('Seattle%2C+WA', 'spam.example'),
      ),
      '/free-meals/seattle-wa',
    );
  });

  test('without a place it points to the topic hub', () => {
    const search = 'query=BD-5000.8300&query_type=taxonomy';
    assert.equal(canonical(search), '/free-meals');
    assert.equal(canonical(`${search}&location=Everywhere`), '/free-meals');
  });

  test('refined searches point to the plain page, page 2 to page 2', () => {
    for (const refinement of [
      'sort=distance',
      'distance=10',
      'age=30',
      'filters%5Bcost%5D%5B0%5D=free',
      'sort=distance&page=2',
    ]) {
      assert.equal(
        canonical(`${inSeattle}&${refinement}`),
        '/free-meals/seattle-wa',
        refinement,
      );
    }
    assert.equal(
      canonical(`${inSeattle}&page=2`),
      '/free-meals/seattle-wa?page=2',
    );
  });

  for (const [name, search] of [
    [
      'a page coverage hides',
      inSeattle.replace('place%3A5363000', 'county%3A53041'),
    ],
    ['a place without pages', inSeattle.replace('5363000', '5370000')],
    ['a topic with no listed page', 'query=PH-1000&query_type=taxonomy'],
    ['only some of the codes', 'query=BH-3800.7000&query_type=taxonomy'],
    ['more codes', 'query=BD-5000.8300,PH-1000&query_type=taxonomy'],
    [
      'an address',
      'query=BD-5000.8300&query_type=taxonomy&location=1+Main+St&coords=-122,47',
    ],
    ['a text search', 'query=free+meals&query_type=text'],
    ['a hybrid search', 'query=BD-5000.8300&query_type=hybrid'],
    ['an organization search', `${inSeattle}&organization_id=abc`],
    [
      'the taxonomy parameter on v1',
      'taxonomy=BD-5000.8300&query_type=taxonomy',
    ],
  ]) {
    test(`none for ${name}`, () => assert.equal(canonical(search), null));
  }

  test('a page turned off is gone from the map', () => {
    const on = buildLandingSearchMap(topics, rows.slice(1));
    assert.equal(canonical(inSeattle, { on }), null);
  });

  test('a page without an address in the locale has none', () => {
    const on = buildLandingSearchMap(topics, [
      row('1', seattle, null),
      row('1', lewis, 'free-meals/lewis-county-wa'),
    ]);
    assert.equal(canonical(inSeattle, { on }), null);
  });
});

describe('v1 tidy canonical', () => {
  const tidy = (search: string, place: string | null = 'Seattle, WA') => {
    const { intent, envelope } = liftQueryString(search);
    const written = taxonomyCanonicalSearch(intent, envelope, 'classic', {
      v2: false,
      place,
    });
    return written && serializeSearchUrl(written.intent, written.envelope);
  };

  test('spam variants share one URL, with the codes in query', () => {
    const expected =
      '/search?query=BD-5000.8300&query_type=taxonomy&location=Seattle%2C+WA&region=place%3A5363000';
    assert.equal(tidy(inSeattle), expected);
    assert.equal(
      tidy(
        `${inSeattle
          .replace('Free+Meals', 'spam')
          .replace('Seattle%2C+WA', 'spam')}&gclid=1`,
      ),
      expected,
    );
  });

  test('none without the region name, on page 2, or for an address', () => {
    assert.equal(tidy(inSeattle, null), null);
    assert.equal(tidy(`${inSeattle}&page=2`), null);
    assert.equal(
      tidy('query=BD&query_type=taxonomy&location=1+Main+St&coords=-122,47'),
      null,
    );
    assert.equal(tidy('taxonomy=BD&query_type=taxonomy'), null);
  });
});

describe('topic names', () => {
  const appConfig = {
    topics: {
      iconSize: 'small' as const,
      list: [
        {
          name: 'Food',
          subtopics: [
            {
              name: 'Card meals',
              queryType: 'taxonomy' as const,
              query: 'BD-5000.8300',
            },
            {
              name: 'Pantry',
              queryType: 'taxonomy' as const,
              query: 'BD-1800.2000',
            },
            { name: 'Text', queryType: 'text' as const, query: 'LE' },
          ],
        },
      ],
    },
    suggestions: [
      { value: 'Food bank', taxonomies: 'BD-1800.2000' },
      { value: 'Doctors', taxonomies: 'LV, LE' },
    ],
  };
  const name = (codes: string[]) => configuredTopicName(codes, map, appConfig);

  test('landing topic, then topic card, then suggestion', () => {
    assert.equal(name(['BD-5000.8300']), 'Free Meals');
    assert.equal(name(['BD-1800.2000']), 'Pantry');
    assert.equal(name(['LE', 'LV']), 'Doctors');
    assert.equal(name(['LE']), null);
  });

  test('taxonomy names join up to three, and only when all are known', () => {
    assert.equal(joinTaxonomyNames(['A', 'B']), 'A, B');
    assert.equal(joinTaxonomyNames(['A', null]), null);
    assert.equal(joinTaxonomyNames(['A', 'B', 'C', 'D']), null);
    assert.equal(joinTaxonomyNames([]), null);
  });

  test('a failed Norse-API lookup is an error, not an unknown code', () => {
    assert.throws(() => namesFromTerms({}, ['LE']));
    assert.deepEqual(
      namesFromTerms(
        { hits: { hits: [{ _source: { code: 'LE', name: 'Care' } }] } },
        ['LE', 'ZZ'],
      ),
      ['Care', null],
    );
  });

  test('the same codes in any order are one key', () => {
    assert.equal(codeSetKey('B, A,B'), codeSetKey(['A', 'B']));
  });
});

describe('texts', () => {
  const strings = {
    topicInPlace: '{topic} in {location}',
    topicInPlaceDescription: 'Find {topic} in {location}, from {name}.',
    topicDescription: 'Find {topic}, from {name}.',
    results: 'Search results',
    resultsInPlace: 'Search results in {location}',
  };
  const texts = (topicName: string | null, place: string | null) =>
    searchSeoTexts({ topic: topicName, place, brand: 'WA 211', strings });

  test('topic and place, topic only, place only, neither', () => {
    assert.deepEqual(texts('Free Meals', 'Seattle, WA'), {
      heading: 'Free Meals in Seattle, WA',
      title: 'Free Meals in Seattle, WA | WA 211',
      description: 'Find Free Meals in Seattle, WA, from WA 211.',
    });
    assert.equal(texts('Free Meals', null).title, 'Free Meals | WA 211');
    assert.deepEqual(texts(null, 'Seattle, WA'), {
      heading: 'Search results in Seattle, WA',
      title: 'Search results in Seattle, WA | WA 211',
      description: null,
    });
    assert.equal(texts(null, null).title, 'Search results | WA 211');
  });
});

describe('lookup budget', () => {
  test('a slow or failed lookup is null and not asked again', async () => {
    const failures: string[] = [];
    const withinBudget = createBudget({
      budgetMs: 10,
      retryAfterMs: 60_000,
      onFailure: (key) => failures.push(key),
    });
    let calls = 0;
    const slow = () => {
      calls += 1;
      return new Promise<string>((resolve) => setTimeout(resolve, 40, 'late'));
    };
    assert.equal(await withinBudget('slow', slow), null);
    assert.equal(await withinBudget('slow', slow), null);
    assert.equal(calls, 1);
    assert.equal(
      await withinBudget('broken', () => Promise.reject(new Error('down'))),
      null,
    );
    assert.equal(await withinBudget('fine', async () => 'ok'), 'ok');
    assert.deepEqual(failures, ['slow', 'broken']);
    // The late answer is in: the wait is over. A broken lookup still waits.
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(await withinBudget('slow', async () => 'cached'), 'cached');
    assert.equal(await withinBudget('broken', async () => 'back'), null);
  });
});
