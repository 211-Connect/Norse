/** Where browser events get their fields (ISS-3173–3175, docs/analytics-events.md "Browser events"). */

import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { fromSearch } from '../src/app/(app)/shared/context/listing-analytics-context';
import { resourceViewEntry } from '../src/app/(app)/features/resource/lib/resource-view-entry';
import { browserTitle } from '../src/lib/analytics-events/browser-events';
import { withSharedEntry } from '../src/lib/public-endpoint/share-links';
import {
  LINKED_SESSION_KEY,
  VISITOR_ID_KEY,
  visitLinkFor,
} from '../src/app/(app)/shared/lib/visit-link';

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

describe('visitLinkFor', () => {
  const SESSION_1 = 'a'.repeat(32);
  const SESSION_2 = 'b'.repeat(32);
  const ID = '019b4b5c-1a2b-7c3d-8e4f-5a6b7c8d9e10';
  const memory = () => {
    const items = new Map<string, string>();
    return {
      items,
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    };
  };

  test('a new browser gets a visitorId, once for its session', () => {
    const storage = memory();
    assert.deepEqual(
      visitLinkFor(SESSION_1, storage, () => ID),
      {
        event: 'visit_link',
        visitorId: ID,
        isNewVisitor: true,
      },
    );
    assert.equal(storage.items.get(VISITOR_ID_KEY), ID);
    assert.equal(storage.items.get(LINKED_SESSION_KEY), SESSION_1);
    assert.equal(
      visitLinkFor(SESSION_1, storage, () => 'x'),
      null,
    );
  });

  test('the next session keeps the visitorId and is not new', () => {
    const storage = memory();
    visitLinkFor(SESSION_1, storage, () => ID);
    assert.deepEqual(
      visitLinkFor(SESSION_2, storage, () => 'other'),
      {
        event: 'visit_link',
        visitorId: ID,
        isNewVisitor: false,
      },
    );
  });

  test('an unreadable kept id is replaced', () => {
    const storage = memory();
    storage.items.set(VISITOR_ID_KEY, 'not-a-uuid');
    assert.equal(
      visitLinkFor(SESSION_1, storage, () => ID)?.isNewVisitor,
      true,
    );
    assert.equal(storage.items.get(VISITOR_ID_KEY), ID);
  });

  test('nothing without a session, without storage, or when storage throws', () => {
    assert.equal(visitLinkFor('', memory()), null);
    assert.equal(visitLinkFor(undefined, memory()), null);
    assert.equal(visitLinkFor(SESSION_1, null), null);
    const throwing = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => undefined,
    };
    assert.equal(visitLinkFor(SESSION_1, throwing), null);
  });

  test('a failed write never leaves an id the server did not see as known', () => {
    const storage = memory();
    let calls = 0;
    const failingIdWrite = {
      getItem: storage.getItem,
      setItem: (key: string, value: string) => {
        calls += 1;
        if (key === VISITOR_ID_KEY) throw new Error('quota');
        storage.setItem(key, value);
      },
    };
    assert.equal(
      visitLinkFor(SESSION_1, failingIdWrite, () => ID),
      null,
    );
    assert.equal(storage.items.has(VISITOR_ID_KEY), false);
    assert.equal(calls, 2);
    // The next session starts over as a new visitor.
    assert.equal(
      visitLinkFor(SESSION_2, storage, () => ID)?.isNewVisitor,
      true,
    );
  });
});
