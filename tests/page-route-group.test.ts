import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { pageRouteGroup } from '@/lib/telemetry/page-route';

describe('pageRouteGroup', () => {
  test('a landing-shaped path is landing, with or without a locale', () => {
    assert.equal(pageRouteGroup('/food-pantries/tacoma-wa'), 'landing');
    assert.equal(
      pageRouteGroup('/es/bancos-de-alimentos/tacoma-wa'),
      'landing',
    );
  });

  test("Arcjet's routes are kept", () => {
    assert.equal(pageRouteGroup('/search'), 'search');
    assert.equal(pageRouteGroup('/en/search/abc-123'), 'resource');
  });

  test('reserved first segments, hubs and other shapes stay other', () => {
    assert.equal(pageRouteGroup('/sitemap/food-pantries'), 'other');
    assert.equal(pageRouteGroup('/es/favorites/list'), 'other');
    assert.equal(pageRouteGroup('/food-pantries'), 'other');
    assert.equal(pageRouteGroup('/'), 'other');
    assert.equal(pageRouteGroup('/a/b/c'), 'other');
    assert.equal(pageRouteGroup('/Food/Tacoma'), 'other');
  });
});
