/** Where browser events get their fields (ISS-3173–3175, docs/analytics-events.md "Browser events"). */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { fromSearch } from '../src/app/(app)/shared/context/listing-analytics-context';
import { resourceViewEntry } from '../src/app/(app)/features/resource/lib/resource-view-entry';
import { browserTitle } from '../src/lib/analytics-events/browser-events';
import { withSharedEntry } from '../src/lib/public-endpoint/share-links';

const RESOURCE =
  'https://tenant.example/en/search/0195c2c4-7f1a-7c8e-9a5b-1d2e3f4a5b6c';

describe('resourceViewEntry', () => {
  test('a result card wins over everything else', () => {
    assert.equal(
      resourceViewEntry({
        cardEntry: 'topic_card',
        url: `${RESOURCE}?entry=shared`,
        referrer: 'https://google.com/',
        loadedUrl: RESOURCE,
        firstView: true,
      }),
      'topic_card',
    );
  });

  test('a share link is shared, whatever the referrer', () => {
    assert.equal(
      resourceViewEntry({
        url: `${RESOURCE}?entry=shared`,
        referrer: 'https://mail.example/',
        loadedUrl: `${RESOURCE}?entry=shared`,
        firstView: true,
      }),
      'shared',
    );
  });

  test('a page loaded from another site is external', () => {
    assert.equal(
      resourceViewEntry({
        url: RESOURCE,
        referrer: 'https://www.google.com/',
        loadedUrl: RESOURCE,
        firstView: true,
      }),
      'external',
    );
  });

  test('no referrer, or one from this site, is direct', () => {
    for (const referrer of ['', 'https://tenant.example/en/favorites']) {
      assert.equal(
        resourceViewEntry({
          url: RESOURCE,
          referrer,
          loadedUrl: RESOURCE,
          firstView: true,
        }),
        'direct',
      );
    }
  });

  test('after an in-app navigation the first page’s referrer is not this page’s', () => {
    assert.equal(
      resourceViewEntry({
        url: RESOURCE,
        referrer: 'https://www.google.com/',
        loadedUrl: 'https://tenant.example/en',
        firstView: true,
      }),
      'direct',
    );
    assert.equal(
      resourceViewEntry({
        url: RESOURCE,
        referrer: 'https://www.google.com/',
        loadedUrl: null,
        firstView: true,
      }),
      'direct',
    );
  });
});

test('back on the first page after in-app navigation is not external again', () => {
  assert.equal(
    resourceViewEntry({
      url: RESOURCE,
      referrer: 'https://www.google.com/',
      loadedUrl: RESOURCE,
      firstView: false,
    }),
    'direct',
  );
});

describe('withSharedEntry', () => {
  test('marks a resource page, with or without a locale, keeping its query', () => {
    assert.equal(
      withSharedEntry(`${RESOURCE}?a=1`),
      `${RESOURCE}?a=1&entry=shared`,
    );
    assert.equal(
      withSharedEntry(
        'https://tenant.example/search/0195c2c4-7f1a-7c8e-9a5b-1d2e3f4a5b6c',
      ),
      'https://tenant.example/search/0195c2c4-7f1a-7c8e-9a5b-1d2e3f4a5b6c?entry=shared',
    );
  });

  test('marks an original-id resource page too', () => {
    assert.equal(
      withSharedEntry('https://tenant.example/en/details/original/abc-123'),
      'https://tenant.example/en/details/original/abc-123?entry=shared',
    );
  });

  test('leaves other pages and unreadable URLs as they are', () => {
    for (const target of [
      'https://tenant.example/en/search?query=food',
      'https://tenant.example/en/favorites/0195c2c4-7f1a-7c8e-9a5b-1d2e3f4a5b6c',
      '/en/search/0195c2c4-7f1a-7c8e-9a5b-1d2e3f4a5b6c',
    ]) {
      assert.equal(withSharedEntry(target), target);
    }
  });
});

test('fromSearch: rank only with its searchId, and only a positive one', () => {
  const searchId = '0195c2c4-7f1a-7c8e-9a5b-1d2e3f4a5b6c';
  assert.deepEqual(fromSearch(searchId, 3), { searchId, rank: 3 });
  assert.deepEqual(fromSearch(searchId, null), { searchId });
  assert.deepEqual(fromSearch(searchId, 0), { searchId });
  assert.deepEqual(fromSearch(undefined, 3), {});
  assert.deepEqual(fromSearch(null, null), {});
});

test('browserTitle: trimmed, cut to 200 characters, null when empty', () => {
  assert.equal(browserTitle('  Food bank  '), 'Food bank');
  assert.equal(browserTitle('x'.repeat(250))?.length, 200);
  assert.equal(browserTitle('   '), null);
  assert.equal(browserTitle(undefined), null);
});
