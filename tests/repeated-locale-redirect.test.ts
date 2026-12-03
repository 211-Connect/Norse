// From v2.5.0 to v2.29.0 pagination wrote `/es/es/search?…&page=N` on every non-default locale (see
// tests/locale-prefix-links.test.ts). Google still holds ~700 of those URLs for search.211md.org alone and
// keeps recrawling them as 404s. The proxy answers a repeated leading locale with a 301 to the single-prefix
// URL, query string intact, before the tenant lookup, so the crawler is sent on to the real page for free.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NextRequest } from 'next/server';

import { proxy } from '../src/proxy';

const ORIGIN = 'https://search.211md.org';
const REPRO_QUERY =
  '?query=HH-0500.8000-150,PH-3500&query_label=HH-0500.8000-150&query_type=taxonomy&distance=25&page=2';

/** Run the proxy, failing the test if it reaches out to the CMS or anywhere else. */
async function run(path: string) {
  const realFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (async () => {
    fetched++;
    throw new Error('the proxy should not fetch for a repeated-locale URL');
  }) as typeof fetch;
  try {
    const response = await proxy(new NextRequest(new URL(`${ORIGIN}${path}`)));
    return { response, fetched };
  } finally {
    globalThis.fetch = realFetch;
  }
}

for (const [from, to] of [
  // The reported URL, page 2 of a Spanish taxonomy search.
  [`/es/es/search${REPRO_QUERY}`, `/es/search${REPRO_QUERY}`],
  // Page 1, with the entry marker and a label holding an encoded line break.
  [
    '/es/es/search?query=HH-0500.8000&query_label=Cuidado%20%0Ade%20la%20salud&query_type=taxonomy&entry=topic_card&page=1',
    '/es/search?query=HH-0500.8000&query_label=Cuidado%20%0Ade%20la%20salud&query_type=taxonomy&entry=topic_card&page=1',
  ],
  // Favorites pagination had the same bug.
  ['/es/es/favorites?page=2', '/es/favorites?page=2'],
  // Any locale, including the three-letter and script-tagged ones.
  ['/fr/fr/search?query=food', '/fr/search?query=food'],
  ['/haw/haw/search', '/haw/search'],
  ['/zh-Hans/zh-Hans/search', '/zh-Hans/search'],
  // A resource page, and the bare doubled home page.
  [
    '/es/es/search/0b3c2c55-5f5d-4c1e-9d41-6c1f0f1d6a11',
    '/es/search/0b3c2c55-5f5d-4c1e-9d41-6c1f0f1d6a11',
  ],
  ['/es/es', '/es'],
  ['/es/es/', '/es/'],
  // More than one repeat collapses in a single hop.
  ['/es/es/es/search?page=3', '/es/search?page=3'],
]) {
  test(`301 ${from} → ${to}`, async () => {
    const { response, fetched } = await run(from);
    assert.equal(response.status, 301);
    assert.equal(response.headers.get('location'), `${ORIGIN}${to}`);
    assert.equal(fetched, 0, 'answered before the tenant lookup');
  });
}

for (const path of [
  `/es/search${REPRO_QUERY}`, // the correct URL
  '/search?query=food', // the default locale, unprefixed
  '/es/en/search', // two different locales: not a repeat
  '/xx/xx/search', // not a locale Norse knows
  '/directories/directories', // a repeated route segment, not a locale
]) {
  test(`no repeated-locale redirect for ${path}`, async () => {
    const { response } = await run(path);
    assert.notEqual(
      response.status,
      301,
      `unexpected 301 to ${response.headers.get('location')}`,
    );
  });
}
